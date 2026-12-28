// Netlify Server entry: runs the whole Express + Socket.IO backend; frontend/ is served by Netlify's CDN.
import { createRequire } from 'node:module';
import { onShutdown } from '@netlify/server';

// Loaded at runtime from the files in includedFiles: bundling breaks mongoose's own require('mongodb/...') calls.
const require = createRequire(new URL('../../backend/server.js', import.meta.url));
const mongoose = require('mongoose');
const { createAdapter } = require('@socket.io/mongo-adapter');
const connectDB = require('./config/db');
const { createServer } = require('./server');

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('Set JWT_SECRET to a random value of at least 32 characters');

// A failure here stops the deploy from being published, so a broken database never replaces a working site.
await connectDB();
// Instances overlap during deploys and restarts, so socket events and presence go through MongoDB change streams.
const events = mongoose.connection.db.collection('socket.io-adapter-events');
await events.createIndex({ createdAt: 1 }, { expireAfterSeconds: 3600 });

const { server, io } = createServer();
io.adapter(createAdapter(events, { addCreatedAtField: true }));

onShutdown(async ({ drained }) => {
  // Closing the transport (not disconnectSockets) makes browsers reconnect to the new instance.
  io.engine.close();
  await drained;
  await mongoose.disconnect();
});

export const config = {
  // Socket.IO connects to exactly /socket.io/, which the wildcard alone does not match on Netlify's CDN.
  path: ['/api/*', '/socket.io', '/socket.io/*'],
  includedFiles: ['../../backend/**', '!../../backend/.env', '!../../backend/.git/**', '!../../backend/test/**', '!../../backend/node_modules/.cache/**'],
};
export default server;
