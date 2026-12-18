import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const clusterUrl = process.env.MONGODB_URL;

// unlike .connect() which sets up only one locked DB connection , .creatConnection() creates isolation connection pool
export const clusterConnection = mongoose.createConnection(clusterUrl, {
    serverSelectionTimeoutMS: 8000, waitQueueTimeoutMS: 5000,
    maxPoolSize: 15, //15 DB opeations at once
});


clusterConnection.on("connected", () => {
    console.log("Connected with cluster successfully");
});

clusterConnection.on("error", (error) => {
    console.error("Error occurred during cluster connection: " + error.message);
});

clusterConnection.on("disconnected", () => {
    console.warn("Database cluster connection disconnected! Trying to reconnect...");
});

clusterConnection.on("reconnected", () => {
    console.log("Database cluster connection reconnected successfully.");
});

export const connectDB = () => clusterConnection.asPromise();
