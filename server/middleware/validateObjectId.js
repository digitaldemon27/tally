import { validateObjectId as check } from '../utils/validation.js';

export const validateObjectId = (req, res, next) => {
    for (const [key, name] of [['identityId', 'identity'], ['entryId', 'entry'], ['id', 'record']]) {
        if (req.params[key] !== undefined && !check(req.params[key], res, name)) return;
    }
    next();
};
