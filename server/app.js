import { fileURLToPath } from 'node:url';
import { clusterConnection } from "./config/dbConfig.js"
import { IANAZone } from 'luxon';
import express from 'express';
import redis from "./config/redisConfig.js";

import cors from 'cors';
import cookieParser from 'cookie-parser';
import masterRoutes from './routes/masterRoutes.js';

export const app = express();
app.disable("x-powered-by");
if (process.env.RENDER === 'true') app.set('trust proxy', 1);
app.use((req,res,next)=>{
    res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
        'X-Frame-Options':'DENY'});
    next();
});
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
    res.set('Cache-Control', 'no-store');
    req.body ??= {};
    const zone = req.get('X-Timezone');
    if (zone !== undefined && !IANAZone.isValidZone(zone)) {
        return res.status(400).json({success: false, message: "Invalid timezone"});
    }
    if (req.query.after !== undefined && (typeof req.query.after !== 'string' || !/^[a-f0-9]{24}$/i.test(req.query.after))) {
        return res.status(400).json({message: 'Invalid page cursor'});
    }
    next();
}, masterRoutes);

app.use('/api', (req, res) => res.status(404).json({ message: 'Unknown API endpoint' }));

if (process.env.NODE_ENV === 'production') {
    app.use(express.static(fileURLToPath(new URL('../dist/',import.meta.url)),{
        dotfiles:'ignore',maxAge:0,redirect:false
    }));
    app.use((req,res)=>res.status(404).type('text').send('Not found'));
}

// Error Handler
app.use((err, req, res, next) => {
    if (!err.status || err.status >= 500) console.error("Request failed", err.name);

    const isProduction = process.env.NODE_ENV === 'production';
    res.status(err.status || 500).json({
        success: false,
        message: isProduction ? 'Internal Server Error' : err.message
    });
});
