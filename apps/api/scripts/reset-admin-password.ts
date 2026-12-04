import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { hashPassword } from '../src/utils/password.js';
import { AdminUser } from '../src/models/AdminUser.js';

// Usage: ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='new-pass' npm run reset-admin-password
// With no ADMIN_EMAIL, lists admin emails and exits.
async function run() {
  const email = process.env.ADMIN_EMAIL?.toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD;

  await mongoose.connect(env.MONGO_URI);

  if (!email) {
    const admins = await AdminUser.find({}, 'email isActive').lean();
    console.log('Admin users:');
    for (const a of admins) console.log(`  ${a.email}${a.isActive ? '' : ' (inactive)'}`);
    console.log('\nRe-run with ADMIN_EMAIL and ADMIN_PASSWORD set.');
    process.exit(0);
  }
  if (!password || password.length < 8) {
    console.error('ADMIN_PASSWORD must be set and at least 8 characters.');
    process.exit(1);
  }

  const user = await AdminUser.findOne({ email });
  if (!user) {
    console.error(`No admin user with email ${email}`);
    process.exit(1);
  }

  user.passwordHash = await hashPassword(password);
  user.isActive = true;
  await user.save();
  console.log(`Password updated for ${email}`);
  process.exit(0);
}

run().catch((err) => {
  console.error('Failed to reset admin password:', err);
  process.exit(1);
});
