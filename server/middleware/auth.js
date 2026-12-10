import jwt from 'jsonwebtoken';
import User from '../models/User.js';

export const protect = async (req, res, next) => {
  let token;
  const authorization = req.headers.authorization;
  if (authorization) {
    const bearerMatch = authorization.match(/^Bearer\s+(\S+)$/i);
    if (!bearerMatch) {
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
    token = bearerMatch[1];
  } else if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({ message: 'Not authorized' });
    }
    if (
      user.isSuspended ||
      user.isActive === false ||
      (decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)
    ) {
      return res.status(401).json({ message: 'Not authorized' });
    }
    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

export const optionalProtect = (req, res, next) => {
  if (!req.headers.authorization && !req.cookies?.token) return next();
  return protect(req, res, next);
};

export const generateToken = (userId, tokenVersion = 0) => {
  return jwt.sign({ id: userId, tokenVersion }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRE || '30d',
  });
};