import { NextFunction, Request, Response } from 'express';

export const wrap = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => fn(req, res, next).catch(next);

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
