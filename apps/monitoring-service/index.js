const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const { Queue, QueueEvents, Worker } = require('bullmq');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT ? Number(process.env.REDIS_PORT) : 6379;
const redisConnection = { host: REDIS_HOST, port: REDIS_PORT };

const queues = [
  { name: 'analysis-queue', label: 'Analysis' },
  { name: 'sentiment-queue', label: 'Sentiment' },
  { name: 'summary-queue', label: 'Summary' },
  { name: 'aggregation-queue', label: 'Aggregation' }
];

const queueObjects = queues.reduce((acc, q) => {
  acc[q.name] = new Queue(q.name, { connection: redisConnection });
  return acc;
}, {});

const state = {
  queueStats: {},
  metrics: {
    jobsProcessed: 0,
    averageDurationMs: 0,
    failures: 0,
    retries: 0
  },
  workerStatus: {
    analysis: 'idle',
    sentiment: 'idle',
    summary: 'idle',
    aggregation: 'idle'
  },
  tasks: {}
};

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/status', async (req, res) => {
  await refreshQueueStats();
  res.json({ queueStats: state.queueStats, metrics: state.metrics, tasks: state.tasks, workerStatus: state.workerStatus });
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

io.on('connection', (socket) => {
  socket.emit('initial', {
    queueStats: state.queueStats,
    metrics: state.metrics,
    workerStatus: state.workerStatus,
    tasks: state.tasks
  });
});

async function refreshQueueStats() {
  for (const { name, label } of queues) {
    const counts = await queueObjects[name].getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed');
    state.queueStats[name] = { label, ...counts };
  }
}

async function broadcast(event, payload) {
  io.emit(event, payload);
}

async function updateMetrics(update) {
  if (update.processed) {
    state.metrics.jobsProcessed += update.processed;
  }
  if (update.durationMs) {
    const previousTotal = state.metrics.averageDurationMs * (state.metrics.jobsProcessed - update.processed);
    state.metrics.averageDurationMs = Math.round((previousTotal + update.durationMs * update.processed) / state.metrics.jobsProcessed);
  }
  if (update.failures) {
    state.metrics.failures += update.failures;
  }
  if (update.retries) {
    state.metrics.retries += update.retries;
  }
}

function connectQueueEvents(queueName, label) {
  const queueEvents = new QueueEvents(queueName, { connection: redisConnection });

  queueEvents.on('active', async ({ jobId }) => {
    const job = await queueObjects[queueName].getJob(jobId);
    if (!job) return;
    const taskId = job.data.taskId || jobId;
    state.tasks[taskId] = state.tasks[taskId] || { taskId, prompt: job.data.prompt, timeline: [] };
    state.tasks[taskId].timeline.push({ stage: label, status: 'processing', timestamp: Date.now() });
    state.workerStatus[label.toLowerCase()] = 'processing';
    await refreshQueueStats();
    broadcast('update', { queueStats: state.queueStats, workerStatus: state.workerStatus, tasks: state.tasks });
    io.emit('stage', { taskId, stage: label, status: 'processing', timestamp: Date.now() });
  });

  queueEvents.on('completed', async ({ jobId, returnvalue }) => {
    const job = await queueObjects[queueName].getJob(jobId);
    if (!job) return;
    const taskId = job.data.taskId || jobId;
    state.tasks[taskId] = state.tasks[taskId] || { taskId, prompt: job.data.prompt, timeline: [] };
    state.tasks[taskId].timeline.push({ stage: label, status: 'completed', timestamp: Date.now() });
    state.workerStatus[label.toLowerCase()] = 'idle';
    await updateMetrics({ processed: 1, durationMs: returnvalue?.durationMs || 0 });
    await refreshQueueStats();
    broadcast('update', { queueStats: state.queueStats, workerStatus: state.workerStatus, metrics: state.metrics, tasks: state.tasks });
    io.emit('stage', { taskId, stage: label, status: 'completed', timestamp: Date.now(), durationMs: returnvalue?.durationMs || 0 });
  });

  queueEvents.on('failed', async ({ jobId, failedReason }) => {
    const job = await queueObjects[queueName].getJob(jobId);
    if (!job) return;
    const taskId = job.data.taskId || jobId;
    state.tasks[taskId] = state.tasks[taskId] || { taskId, prompt: job.data.prompt, timeline: [] };
    state.tasks[taskId].timeline.push({ stage: label, status: 'failed', reason: failedReason, timestamp: Date.now() });
    state.workerStatus[label.toLowerCase()] = 'idle';
    const retryUpdate = job.attemptsMade > 0 ? { retries: 1 } : {};
    await updateMetrics({ failures: 1, ...retryUpdate });
    await refreshQueueStats();
    broadcast('update', { queueStats: state.queueStats, workerStatus: state.workerStatus, metrics: state.metrics, tasks: state.tasks });
    io.emit('stage', { taskId, stage: label, status: 'failed', reason: failedReason, timestamp: Date.now() });
  });

  queueEvents.on('waiting', () => {
    refreshQueueStats().then(() => broadcast('update', { queueStats: state.queueStats }));
  });
}

async function startAggregator() {
  const aggregationQueue = new Queue('aggregation-queue', { connection: redisConnection });

  const aggregationWorker = new Worker(
    'aggregation-queue',
    async (job) => {
      state.workerStatus.aggregation = 'processing';
      await broadcast('task-finalized', { taskId: job.data.taskId, result: job.data });
      return { ...job.data, durationMs: 700 };
    },
    { connection: redisConnection }
  );

  aggregationWorker.on('completed', async (job) => {
    state.workerStatus.aggregation = 'idle';
    state.tasks[job.data.taskId] = state.tasks[job.data.taskId] || { taskId: job.data.taskId, prompt: job.data.prompt, timeline: [] };
    state.tasks[job.data.taskId].timeline.push({ stage: 'Aggregation', status: 'completed', timestamp: Date.now() });
    await updateMetrics({ processed: 1, durationMs: 700 });
    await refreshQueueStats();
    broadcast('update', { queueStats: state.queueStats, workerStatus: state.workerStatus, metrics: state.metrics, tasks: state.tasks });
  });

  aggregationWorker.on('failed', async (job, err) => {
    state.workerStatus.aggregation = 'idle';
    await updateMetrics({ failures: 1 });
    await refreshQueueStats();
    broadcast('update', { queueStats: state.queueStats, workerStatus: state.workerStatus, metrics: state.metrics });
  });
}

async function startMonitoring() {
  for (const queue of queues) {
    connectQueueEvents(queue.name, queue.label);
  }

  await refreshQueueStats();
  await startAggregator();

  const port = process.env.PORT || 5000;
  server.listen(port, () => {
    console.log(`Monitoring service listening on http://localhost:${port}`);
  });
}

startMonitoring().catch((err) => {
  console.error(err);
  process.exit(1);
});
