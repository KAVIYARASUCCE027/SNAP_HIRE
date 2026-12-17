import mongoose, { Schema, Document } from 'mongoose';

export interface IProcessedEvent extends Document {
    eventId: string;
    processedAt: Date;
}

const ProcessedEventSchema: Schema = new Schema({
    eventId: { type: String, required: true, unique: true },
    processedAt: { type: Date, default: Date.now }
});

export default mongoose.model<IProcessedEvent>('ProcessedEvent', ProcessedEventSchema);
