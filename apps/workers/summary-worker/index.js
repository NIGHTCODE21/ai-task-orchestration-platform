const { Worker, Queue } = require('bullmq');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT ? Number(process.env.REDIS_PORT) : 6379;
const connection = { host: REDIS_HOST, port: REDIS_PORT };

const aggregationQueue = new Queue('aggregation-queue', { connection });

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

new Worker(
  'summary-queue',
  async (job) => {
    if (job.data.failureStage === 'summary' && job.attemptsMade === 0) {
      throw new Error('Simulated summary failure');
    }

    await delay(2500);
    const summary = `Mock summary: ${job.data.prompt.slice(0, 120)}... processed with ${job.data.sentiment} sentiment.`;
    const payload = {
      taskId: job.data.taskId,
      prompt: job.data.prompt,
      analysis: job.data.analysis,
      sentiment: job.data.sentiment,
      summary,
      failureStage: job.data.failureStage
    };

    await aggregationQueue.add('aggregation', payload, {
      removeOnComplete: true,
      removeOnFail: false
    });

    return { summary, durationMs: 2500 };
  },
  { connection, concurrency: 1 }
).on('error', (err) => {
  console.error('Summary worker error', err);
});

console.log('Summary worker running');
