import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../middleware/authMiddleware';
import { createBypassKey, getActiveBypassKeyExpiry, revokeBypassKeys } from '../utils/bypassKey';

const router = Router();

const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
  if ((req as any).user?.isAdmin) {
    next();
  } else {
    res.status(403).json({ error: 'Access denied: Admins only' });
  }
};

router.use(requireAuth);
router.use(requireAdmin);

router.get('/', async (req, res) => {
  try {
    res.json({ expiresAt: await getActiveBypassKeyExpiry() });
  } catch (error) {
    console.error('Get Bypass Key Error:', error);
    res.status(500).json({ error: 'Failed to read bypass key status' });
  }
});

router.post('/', async (req, res) => {
  try {
    const actor = (req as any).user;
    const created = await createBypassKey(`${actor?.name || 'admin'} (${actor?.userId || 'unknown'})`);
    console.warn(`Bypass key created by ${actor?.name || 'admin'}, expires ${created.expiresAt}`);
    res.json(created);
  } catch (error) {
    console.error('Create Bypass Key Error:', error);
    res.status(500).json({ error: 'Failed to create bypass key' });
  }
});

router.delete('/', async (req, res) => {
  try {
    await revokeBypassKeys();
    console.warn(`Bypass key turned off by ${(req as any).user?.name || 'admin'}`);
    res.json({ message: 'Bypass key turned off' });
  } catch (error) {
    console.error('Revoke Bypass Key Error:', error);
    res.status(500).json({ error: 'Failed to turn off bypass key' });
  }
});

export default router;
