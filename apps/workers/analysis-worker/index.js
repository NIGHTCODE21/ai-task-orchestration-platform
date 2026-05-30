const { Worker, Queue } = require('bullmq');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT ? Number(process.env.REDIS_PORT) : 6379;
const connection = { host: REDIS_HOST, port: REDIS_PORT };

const sentimentQueue = new Queue('sentiment-queue', { connection });

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const worker = new Worker(
  'analysis-queue',
  async (job) => {
    if (job.data.failureStage === 'analysis' && job.attemptsMade === 0) {
      throw new Error('Simulated analysis failure');
    }

    await delay(2200);
    const analysis = `Content analysis: detected ${job.data.prompt.length} characters and a strong objective tone.`;
    const payload = {
      taskId: job.id,
      prompt: job.data.prompt,
      analysis,
      failureStage: job.data.failureStage
    };

    await sentimentQueue.add('sentiment', payload, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: true,
      removeOnFail: false
    });

    return { analysis, durationMs: 2200 };
  },
  { connection, concurrency: 1 }
);

worker.on('error', (err) => {
  console.error('Analysis worker error', err);
});

console.log('Analysis worker running');
