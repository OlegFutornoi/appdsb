import { HomeScreen } from '@ds/screens/HomeScreen.js';
import { LoginModalScreen } from '@ds/screens/LoginModalScreen.js';
import { ProfileScreen } from '@ds/screens/ProfileScreen.js';
import { RegistrationScreen } from '@ds/screens/RegistrationScreen.js';
import { CleanupRegistry } from '@shared/helpers/cleanupRegistry.js';

export const homeScreen = new HomeScreen();

export const loginModal = new LoginModalScreen();

export const profileScreen = new ProfileScreen();

export const registrationScreen = new RegistrationScreen();

export const cleanup = new CleanupRegistry();
