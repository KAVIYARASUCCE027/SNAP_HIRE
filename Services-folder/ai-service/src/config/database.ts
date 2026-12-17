import mongoose from 'mongoose';

export const connectDatabase = async (): Promise<void> => {
    try {
        const uri = process.env.MONGODB_ATLAS_URI || 'mongodb://localhost:27017';
        // dbName instead of splicing the name into the URI: the old string replace produced an
        // invalid name for a URI ending in "/" and a wrong one for a URI that already named a
        // database or had no "/" before its "?".
        await mongoose.connect(uri, { dbName: 'snaphire_ai' });
        console.log('Connected to MongoDB (snaphire_ai)');
    } catch (error) {
        console.error('MongoDB connection error:', error);
        process.exit(1);
    }
};
