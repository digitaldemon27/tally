import dotenv from 'dotenv';
import { connectDB, clusterConnection } from "./config/dbConfig.js"
import express from 'express';
import redis from "./config/redisConfig.js";
import { runMailWorker } from "./services/mailQueue.js";
import cors from 'cors';
import cookieParser from 'cookie-parser';
import masterRoutes from './routes/masterRoutes.js';

//configering env file
dotenv.config({ override: true });

//express route
const app = express();
const port = process.env.PORT || 4000;

// Middleware
app.use(express.json({ limit: '1mb' })); // limiting payload to protect from DoS
app.use(cookieParser());
const allowedOrigins = [
    ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173','http://127.0.0.1:5173','http://localhost:3000']),
    process.env.FRONTEND_URL
].filter(Boolean);

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(Object.assign(new Error("Origin denied"), { status: 403 }));
    },
    exposedHeaders: ["X-Next-Cursor"],
    credentials: true
}));

// Health Check Endpoint (keeps track of DB state)
app.get('/health', (req, res) => {
    const dbState = clusterConnection.readyState;
    if (dbState !== 1 || !redis.isReady) {
        return res.status(503).json({
            success: false,
            status: 'DOWN',
            message: 'Dependency unavailable'
        });
    }
    res.status(200).json({
        success: true,
        status: 'UP',
        message: 'Database is connected'
    });
});

// Routes
app.use('/api', (req, res, next) => {
    if (req.query.after !== undefined && (typeof req.query.after !== 'string' || !/^[a-f0-9]{24}$/i.test(req.query.after))) {
        return res.status(400).json({message: 'Invalid page cursor'});
    }
    next();
}, masterRoutes);

// Error Handler
app.use((err, req, res, next) => {
    console.error(err); // Log the full stack trace securely on the server

    const isProduction = process.env.NODE_ENV === 'production';
    res.status(err.status || 500).json({
        success: false,
        message: isProduction ? 'Internal Server Error' : err.message
    });
});


// Start Server
const startServer = async () => {
    try {
        const { JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, NODE_ENV, FRONTEND_URL } = process.env;
        if (!JWT_ACCESS_SECRET || !JWT_REFRESH_SECRET || JWT_ACCESS_SECRET === JWT_REFRESH_SECRET) {
            throw Error('Configure separate access and refresh secrets');
        }
        if (NODE_ENV === 'production' && !FRONTEND_URL?.startsWith('https://')) {
            throw Error('Set FRONTEND_URL to the HTTPS frontend origin');
        }
        await connectDB();
        await Promise.all(Object.values(clusterConnection.models).map(model => model.init()));

        void runMailWorker();
        app.listen(port, () => {
            console.log(`Server is running on port ${port}`);
        });
    } catch (error) {
        console.error("Startup failed:", error.message);
        process.exit(1);
    }

}
startServer();