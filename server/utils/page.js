import { Types } from 'mongoose';

export const pageSize = 100;
export function cursor(req, direction = 1) {
    const value = req.query.after;
    if (!value) return {};
    if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) throw Error('Invalid cursor');
    return {_id: {[direction === 1 ? '$gt' : '$lt']: new Types.ObjectId(value)}};
}
export function finishPage(rows, res) {
    if (rows.length > pageSize) {
        rows.pop();
        res.set('X-Next-Cursor', String(rows.at(-1)._id));
    }
    return rows;
}
export async function page(query, req, res, direction = 1) {
    const rows = await query.where(cursor(req, direction)).sort({_id: direction}).limit(pageSize + 1).lean();
    return finishPage(rows, res);
}
