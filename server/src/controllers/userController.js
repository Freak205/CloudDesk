const asyncHandler = require('../utils/asyncHandler');
const userService = require('../services/userService');
const { signToken, setAuthCookie } = require('../services/tokenService');

const assignable = asyncHandler(async (_req, res) => {
  res.json({ users: await userService.listAssignable() });
});
const list = asyncHandler(async (req, res) => {
  res.json(await userService.listUsers(req.validated.query));
});
const getOne = asyncHandler(async (req, res) => {
  res.json({ user: await userService.getUser(req.validated.params.id) });
});
const update = asyncHandler(async (req, res) => {
  res.json({ user: await userService.updateUser(req.validated.params.id, req.validated.body) });
});
const setStatus = asyncHandler(async (req, res) => {
  const user = await userService.setUserStatus(req.user, req.validated.params.id, req.validated.body.isActive);
  res.json({ user });
});
const updateProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateProfile(req.user._id, req.validated.body);
  // A password change revokes all sessions; give the current one a fresh cookie so it stays logged in.
  if (req.validated.body.newPassword !== undefined) {
    setAuthCookie(res, signToken(user._id, { tv: user.tokenVersion }));
  }
  res.json({ user });
});

module.exports = { assignable, list, getOne, update, setStatus, updateProfile };
