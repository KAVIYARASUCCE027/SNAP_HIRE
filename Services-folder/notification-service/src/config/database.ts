import mongoose from 'mongoose';

export const connectDatabase = async (): Promise<void> => {
    const mongoUri = process.env.MONGODB_ATLAS_URI;

    if (!mongoUri) {
        throw new Error('MONGODB_ATLAS_URI environment variable is not set');
    }

    try {
        await mongoose.connect(mongoUri, {
            dbName: 'snaphire_notifications'
        });
        console.log('Connected to MongoDB (snaphire_notifications)');
    } catch (error) {
        throw new Error(`Error connecting to MongoDB: ${error}`);
    }
};
