const User = require('../models/User');
const AppError = require('../utils/AppError');
const { ROLES } = require('../utils/constants');
const { buildPagination } = require('../utils/pagination');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function listAssignable() {
  return User.find({ isActive: true }).select('_id name email role').sort({ name: 1 }).lean();
}

async function listUsers({ page, limit, search, role, isActive }) {
  const filter = {};
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }
  if (role) filter.role = role;
  if (isActive !== undefined) filter.isActive = isActive;
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);
  return { users, pagination: buildPagination({ page, limit }, total) };
}

async function getUser(id) {
  const user = await User.findById(id);
  if (!user) throw AppError.notFound('User not found');
  return user;
}

const countOtherActiveAdmins = (id) =>
  User.countDocuments({ role: ROLES.ADMIN, isActive: true, _id: { $ne: id } });

async function updateUser(id, data) {
  const user = await getUser(id);
  if (data.role && data.role !== user.role && user.role === ROLES.ADMIN && user.isActive) {
    if ((await countOtherActiveAdmins(user._id)) === 0) {
      throw AppError.conflict('Cannot demote the last active admin');
    }
  }
  if (data.role && data.role !== user.role) user.$inc('tokenVersion', 1); // end stale sessions
  Object.assign(user, data);
  await user.save(); // duplicate email -> E11000 -> 409 via errorHandler
  return user;
}

async function setUserStatus(actor, id, isActive) {
  const user = await getUser(id);
  if (!isActive && String(user._id) === String(actor._id)) {
    throw AppError.conflict('You cannot deactivate your own account');
  }
  if (!isActive && user.isActive && user.role === ROLES.ADMIN) {
    if ((await countOtherActiveAdmins(user._id)) === 0) {
      throw AppError.conflict('Cannot deactivate the last active admin');
    }
  }
  if (!isActive && user.isActive) user.$inc('tokenVersion', 1); // end stale sessions
  user.isActive = isActive;
  await user.save();
  return user;
}

async function updateProfile(userId, { name, currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+password');
  if (!user) throw AppError.notFound('User not found');
  if (newPassword !== undefined) {
    if (!(await user.comparePassword(currentPassword))) {
      throw AppError.badRequest('Current password is incorrect');
    }
    user.password = newPassword; // pre-save hook hashes
    user.$inc('tokenVersion', 1); // password change revokes every existing session
  }
  if (name !== undefined) user.name = name;
  await user.save();
  return user; // toJSON strips password
}

module.exports = { listAssignable, listUsers, getUser, updateUser, setUserStatus, updateProfile };
