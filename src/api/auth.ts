import express, { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../db/prismaClient.js';

export const authRouter = express.Router();

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_for_local_dev';

authRouter.post('/login', async (req: Request, res: Response): Promise<void> => {
  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
       res.status(400).json({ error: 'Username and password are required' });
       return;
    }

    // Upsert user for POC purposes
    const user = await prisma.user.upsert({
      where: { username },
      update: {},
      create: {
        username,
        passwordHash: password // Mock: storing plain text for POC
      }
    });

    if (user.passwordHash !== password) {
       res.status(401).json({ error: 'Invalid credentials' });
       return;
    }

    // Generate JWT token with userId
    const token = jwt.sign({ userId: user.id, username: user.username }, JWT_SECRET, { expiresIn: '24h' });
    
    res.json({ token, message: 'Login successful' });
  } catch (error: any) {
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
});
