const { Worker, Queue } = require('bullmq');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT ? Number(process.env.REDIS_PORT) : 6379;
const connection = { host: REDIS_HOST, port: REDIS_PORT };

const summaryQueue = new Queue('summary-queue', { connection });

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

new Worker(
  'sentiment-queue',
  async (job) => {
    if (job.data.failureStage === 'sentiment' && job.attemptsMade === 0) {
      throw new Error('Simulated sentiment failure');
    }

    await delay(1800);
    const sentiment = job.data.prompt.includes('?') ? 'questioning / exploratory' : 'neutral / informative';
    const payload = {
      taskId: job.data.taskId,
      prompt: job.data.prompt,
      analysis: job.data.analysis,
      sentiment,
      failureStage: job.data.failureStage
    };

    await summaryQueue.add('summary', payload, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: true,
      removeOnFail: false
    });

    return { sentiment, durationMs: 1800 };
  },
  { connection, concurrency: 1 }
).on('error', (err) => {
  console.error('Sentiment worker error', err);
});

console.log('Sentiment worker running');
