import { Router } from 'express';
import { changePassword, getProfile, loginUser, logoutUser, registerUser, updateProfile, updateProfileImage } from '../controllers/auth.js';
import { authMiddleware } from '../middleware/auth.js';
import { files } from '../middleware/upload.js';

export const authRoutes = Router();
authRoutes.post('/register', registerUser);
authRoutes.post('/login', loginUser);
authRoutes.post('/logout', logoutUser);
authRoutes.get('/me', authMiddleware, getProfile);
authRoutes.put('/change-password', authMiddleware, changePassword);

export const userRoutes = Router();
userRoutes.use(authMiddleware);
userRoutes.get('/profile', getProfile);
userRoutes.put('/profile', updateProfile);
userRoutes.put('/profile-image', files('image'), updateProfileImage);
