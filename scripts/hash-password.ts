/**
 * Produce a scrypt hash to use as ADMIN_PASSWORD, so the plain password is never stored in settings.
 *   npm run hash-password -- "your strong password"
 */
import { AdminAuthService } from "../src/services/AdminAuthService";

const password = process.argv[2];
if (!password || password.length < 12) {
  console.error('Usage: npm run hash-password -- "a password of at least 12 characters"');
  process.exit(1);
}
console.log(AdminAuthService.hashPassword(password));
