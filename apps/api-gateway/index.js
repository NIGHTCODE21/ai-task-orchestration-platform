const express = require('express');
const cors = require('cors');
const { Queue } = require('bullmq');

const REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
const REDIS_PORT = process.env.REDIS_PORT ? Number(process.env.REDIS_PORT) : 6379;
const redisConnection = { host: REDIS_HOST, port: REDIS_PORT };

const analysisQueue = new Queue('analysis-queue', { connection: redisConnection });

const app = express();
app.use(cors());
app.use(express.json());

app.post('/api/tasks', async (req, res) => {
  const { prompt, failureStage } = req.body;
  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'prompt is required' });
  }

  const job = await analysisQueue.add(
    'analysis',
    {
      prompt,
      failureStage: failureStage || null,
      submittedAt: Date.now()
    },
    {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000
      },
      removeOnComplete: true,
      removeOnFail: false
    }
  );

  return res.json({ taskId: job.id });
});

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

const port = process.env.PORT || 4000;
app.listen(port, () => {
  console.log(`API Gateway listening on http://localhost:${port}`);
});
