import mongoose, { Schema, Document } from 'mongoose';

export interface INotification extends Document {
    notificationId: string;
    userId: string;
    type: string;
    title: string;
    message: string;
    entityType: string;
    entityId: string;
    read: boolean;
    createdAt: Date;
    readAt?: Date;
    metadata?: Record<string, any>;
}

const NotificationSchema: Schema = new Schema({
    notificationId: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String, required: true },
    read: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now, index: true },
    readAt: { type: Date },
    metadata: { type: Schema.Types.Mixed }
});

export default mongoose.model<INotification>('Notification', NotificationSchema);

/**
 * The shape the frontend's `Notification` interface actually expects (`id`, `data`) — the raw
 * Mongoose document uses different field names (`notificationId`, `metadata`) and, serialized as
 * JSON, carries no `id` field at all unless the schema explicitly opts a virtual into `toJSON()`,
 * which this one doesn't. Both the REST list endpoint and the Socket.IO push must go through this
 * so a notification renders identically (and "mark as read" — which needs `id` — works) whichever
 * path delivered it. Found while wiring the first candidate-facing notification (assessment
 * assignment) end-to-end: every existing notification type had this same bug already, just never
 * surfaced because nothing had exercised the full list-render + click-to-mark-read path before.
 */
export const toApiShape = (n: INotification) => ({
    id: n.notificationId,
    userId: n.userId,
    type: n.type,
    title: n.title,
    message: n.message,
    entityType: n.entityType,
    entityId: n.entityId,
    read: n.read,
    createdAt: n.createdAt,
    readAt: n.readAt,
    data: n.metadata,
});
