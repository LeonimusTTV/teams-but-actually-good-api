const mongoose = require("mongoose");

// A login started from Teams, waiting for the user to sign in with Discord in
// a browser tab. Only a hash of the secret pairingId is stored.
const pairingSessionSchema = mongoose.Schema({
  pairingIdHash: { type: String, required: true, index: true },
  userCode: { type: String, required: true, index: true },
  status: { type: String, enum: ["pending", "approved"], default: "pending" },
  authId: String,
  expiresAt: { type: Date, required: true },
});

module.exports = mongoose.model("pairingsession", pairingSessionSchema);
