import './config/env.js';
import { connectDB, clusterConnection } from './config/dbConfig.js';
import { runMailWorker } from './services/mailQueue.js';
import { app } from './app.js';

const port = process.env.PORT || 4000;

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
        const topology = await clusterConnection.db.admin().command({ hello: 1 });
        if (!topology.setName && topology.msg !== 'isdbgrid') {
            throw Error('Voting requires a MongoDB replica set. See README.md.');
        }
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