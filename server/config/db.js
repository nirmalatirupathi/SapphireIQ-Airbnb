import mongoose from 'mongoose';

const connectDB = async () => {
  try {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      throw new Error('MONGODB_URI is not defined in environment variables');
    }
    if (mongoose.connection.readyState === 1) {
      return mongoose.connection;
    }
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 15000,
    });
    if (process.env.NODE_ENV !== 'test') {
      console.log('MongoDB Connected');
    }
    return conn;
  } catch (error) {
    throw error;
  }
};

export default connectDB;