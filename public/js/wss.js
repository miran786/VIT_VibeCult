import * as store from "./store.js";
import * as ui from "./ui.js";
import * as webRTCHandler from "./webRTCHandler.js";
import * as constants from "./constants.js";
import * as strangerUtils from "./strangerUtils.js";

let socketIO = null;
// track pending pre-offers to allow a single follow-up retry if no answer arrives
const pendingPreOffers = {}; // calleeId -> timerId

export const registerSocketEvents = (socket) => {
  socketIO = socket;

  socket.on("connect", () => {
    console.log("succesfully connected to socket.io server");
    console.log("Socket ID:", socket.id);
    store.setSocketId(socket.id);
    
    // If user info is stored but not sent yet, send it now
    const userInfo = store.getState().userInfo;
    if (userInfo && userInfo.name && userInfo.keywords) {
      console.log("Sending stored user info after connection");
      socket.emit("user-info", userInfo);
    }
  });

  socket.on("pre-offer", (data) => {
    webRTCHandler.handlePreOffer(data);
  });

  socket.on("pre-offer-answer", (data) => {
    // Cancel any pending retry for this pre-offer if this answer is for us
    try {
      const myId = socket.id;
      if (data.callerSocketId === myId) {
        // find pending timer for the callee (we don't have callee id here),
        // so clear all timers that we started (simple approach)
        Object.values(pendingPreOffers).forEach(t => clearTimeout(t));
        for (const k in pendingPreOffers) delete pendingPreOffers[k];
      }
    } catch (e) {}

    webRTCHandler.handlePreOfferAnswer(data);
  });

  socket.on("user-hanged-up", () => {
    webRTCHandler.handleConnectedUserHangedUp();
  })

  socket.on("webRTC-signaling", (data) => {
    switch (data.type) {
      case constants.webRTCSignaling.OFFER:
        webRTCHandler.handleWebRTCOffer(data);
        break;
      case constants.webRTCSignaling.ANSWER:
        webRTCHandler.handleWebRTCAnswer(data);
        break;
      case constants.webRTCSignaling.ICE_CANDIDATE:
        webRTCHandler.handleWebRTCCandidate(data);
        break;
      default:
        return;
    }
  });

  // --- THIS IS THE FINAL FIX ---
  socket.on("stranger-socket-id", (data) => {
    const { randomStrangerSocketId, partnerInfo } = data;

    if (randomStrangerSocketId) {
      // Partner found, store their info and connect
      if (partnerInfo) {
        store.setRemoteUserInfo(partnerInfo);
        ui.updateRemoteUserInfoDisplay();
      }
      
      // State is already CALL_UNAVAILABLE (thanks to strangerUtils.js)
      console.log("Partner found, connecting...", partnerInfo);
      const videoPlaceholder = document.getElementById("video_placeholder");
      if (videoPlaceholder) {
        videoPlaceholder.querySelector("span").textContent = "Connecting...";
      }
      strangerUtils.connectWithStranger(data);
    } else {
      // No partner was found.
      console.log("No stranger found. Waiting silently for someone to connect.");
      
      // Update placeholder to show we're waiting
      const videoPlaceholder = document.getElementById("video_placeholder");
      if (videoPlaceholder && !videoPlaceholder.classList.contains("display_none")) {
        videoPlaceholder.querySelector("span").textContent = "Waiting for someone to connect...";
      }
      
      // DO NOT show a dialog.
      // ui.showInfoDialog(constants.preOfferAnswer.CALLEE_NOT_FOUND);
      
      // Reset the state back to AVAILABLE so we can receive calls.
      const localStream = store.getState().localStream;
      if (localStream) {
        store.setCallState(constants.callState.CALL_AVAILABLE);
      } else {
        store.setCallState(constants.callState.CALL_AVAILABLE_ONLY_CHAT);
      }
    }
  });
  // --- END OF FIX ---
};

export const sendPreOffer = (data) => {
  console.log("emmiting to server pre offer event", data);
  socketIO.emit("pre-offer", data);

  // Schedule a single follow-up retry for robustness (fires only once)
  try {
    const calleeId = data.calleePersonalCode;
    if (calleeId) {
      if (pendingPreOffers[calleeId]) {
        clearTimeout(pendingPreOffers[calleeId]);
        delete pendingPreOffers[calleeId];
      }
      pendingPreOffers[calleeId] = setTimeout(() => {
        console.log("Pre-offer retry to", calleeId);
        socketIO.emit("pre-offer", data);
        // clear after retry
        clearTimeout(pendingPreOffers[calleeId]);
        delete pendingPreOffers[calleeId];
      }, 600);
    }
  } catch (e) {
    console.warn("Failed to schedule pre-offer retry", e);
  }
};

export const sendPreOfferAnswer = (data) => {
  socketIO.emit("pre-offer-answer", data);
};

export const sendDataUsingWebRTCSignaling = (data) => {
  console.log("sending webRTC-signaling", data.type, "to", data.connectedUserSocketId);
  socketIO.emit("webRTC-signaling", data);
};

export const sendUserHangedUp = (data) => {
  socketIO.emit("user-hanged-up", data);
};

export const changeStrangerConnectionStatus = (data) => {
  socketIO.emit("stranger-connection-status", data);
};

export const getStrangerSocketId = () => {
  socketIO.emit("get-stranger-socket-id")
};

export const sendUserInfo = (data) => {
  if (!socketIO) {
    console.error("SocketIO not initialized!");
    return;
  }
  if (!socketIO.connected) {
    console.warn("Socket not connected, user info will be sent when connected");
    socketIO.once("connect", () => {
      socketIO.emit("user-info", data);
    });
    return;
  }
  console.log("Sending user info to server:", data);
  socketIO.emit("user-info", data);
};