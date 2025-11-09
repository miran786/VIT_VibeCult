import * as wss from './wss.js';
import * as webRTCHandler from './webRTCHandler.js';
import * as store from './store.js';
import * as constants from './constants.js';

let callType;

export const getStrangerSocketIdAndConnect = (strangerCallType) => {
  callType = strangerCallType;
  
  // This is the key: Set state to "busy" (UNAVAILABLE) *before* we search.
  // This prevents the wrong dialog from ever appearing.
  store.setCallState(constants.callState.CALL_UNAVAILABLE);

  // Ask the server for a partner
  wss.getStrangerSocketId();
};

export const connectWithStranger = (data) => {
  const { randomStrangerSocketId } = data;
  
  if (randomStrangerSocketId) {
    // Partner found: proceed to call. State is already UNAVAILABLE.
    // To avoid a race where both peers simultaneously send pre-offers (which
    // can lead to signaling collisions), use a deterministic tie-breaker:
    // the peer with the lexicographically larger socket id will initiate the
    // call (send the pre-offer). The other peer will wait and auto-accept the
    // incoming pre-offer.
    const localSocketId = store.getState().socketId;

    if (!localSocketId) {
      // If we don't have our socket id yet, just send the pre-offer (no delay).
      webRTCHandler.sendPreOffer(callType, randomStrangerSocketId);
      return;
    }

    // Simple deterministic comparison — the peer with larger socket id initiates.
    if (localSocketId > randomStrangerSocketId || localSocketId === randomStrangerSocketId) {
      // Add a tiny delay to avoid rare simultaneous messages and let the
      // callee prepare its state. 150ms is a pragmatic choice.
      setTimeout(() => {
        webRTCHandler.sendPreOffer(callType, randomStrangerSocketId);
      }, 150);
    } else {
      // We're the "callee" in this rendezvous. Wait for the incoming pre-offer.
      console.log("Waiting for partner to initiate the call (tie-breaker)");
      // Ensure our state is set to unavailable so incoming pre-offer is accepted.
      store.setCallState(constants.callState.CALL_UNAVAILABLE);
    }
  }
};