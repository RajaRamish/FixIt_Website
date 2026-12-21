const asyncHandler = require('../utils/asyncHandler');
const providerService = require('../services/providerService');
const { VERIFICATION_STATUS } = require('../constants/providerStatus');

// ---- Provider (own profile) -------------------------------------------------

const createProfile = asyncHandler(async (req, res) => {
  const provider = await providerService.createProfile(req.user, req.validated);
  res.status(201).json({
    success: true,
    message: 'Provider profile created successfully',
    data: { provider },
  });
});

const getMyProfile = asyncHandler(async (req, res) => {
  const provider = await providerService.getOwnProfile(req.user._id);
  res.status(200).json({ success: true, data: { provider } });
});

const updateMyProfile = asyncHandler(async (req, res) => {
  const provider = await providerService.updateOwnProfile(req.user._id, req.validated);
  res.status(200).json({
    success: true,
    message: 'Provider profile updated successfully',
    data: { provider },
  });
});

const updateMyAvailability = asyncHandler(async (req, res) => {
  const provider = await providerService.setOwnAvailability(req.user._id, req.validated.isAvailable);
  res.status(200).json({
    success: true,
    message: provider.isAvailable ? 'You are now available for bookings' : 'You are now unavailable for bookings',
    data: { provider },
  });
});

// ---- Admin ------------------------------------------------------------------

const listAdmin = asyncHandler(async (req, res) => {
  const { providers, pagination } = await providerService.list(req.validated);
  res.status(200).json({ success: true, data: { providers }, pagination });
});

const getAdmin = asyncHandler(async (req, res) => {
  const provider = await providerService.getById(req.validated.id);
  res.status(200).json({ success: true, data: { provider } });
});

const setVerification = asyncHandler(async (req, res) => {
  const { id, ...fields } = req.validated;
  const provider = await providerService.setVerification(id, fields);
  res.status(200).json({
    success: true,
    message:
      provider.verificationStatus === VERIFICATION_STATUS.VERIFIED
        ? 'Provider verified successfully'
        : 'Provider verification rejected',
    data: { provider },
  });
});

const setStatus = asyncHandler(async (req, res) => {
  const provider = await providerService.setStatus(req.validated.id, req.validated.isActive);
  res.status(200).json({
    success: true,
    message: provider.isActive ? 'Provider account activated successfully' : 'Provider account deactivated successfully',
    data: { provider },
  });
});

module.exports = {
  createProfile,
  getMyProfile,
  updateMyProfile,
  updateMyAvailability,
  listAdmin,
  getAdmin,
  setVerification,
  setStatus,
};
