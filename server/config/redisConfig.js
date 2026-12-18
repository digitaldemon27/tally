import { createClient } from 'redis';
import dotenv from 'dotenv';

dotenv.config({ override: true });

const redisClient = createClient({
    url: process.env.REDIS_URL,
    disableOfflineQueue: true,
});

redisClient.on('error', (err) => console.error('Redis Client Error:', err));
redisClient.on('connect', () => console.log('Redis connection established.'));

// Connect on startup
const deadline = setTimeout(() => { console.error("Redis startup timed out"); process.exit(1); }, 10000);
await redisClient.connect();
clearTimeout(deadline);

export default redisClient;