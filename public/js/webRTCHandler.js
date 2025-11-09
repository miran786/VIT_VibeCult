import * as wss from "./wss.js";
import * as constants from "./constants.js";
import * as ui from "./ui.js";
import * as store from "./store.js";
import * as strangerUtils from "./strangerUtils.js";

let connectedUserDetails;
let peerConection;
let dataChannel;

const defaultConstraints = {
  audio: true,
  video: true,
};

const configuration = {
  iceServers: [
    {
      urls: "stun:stun.l.google.com:19302",
    },
  ],
};

export const getLocalPreview = () => {
  // Update placeholder to show we're requesting access
  const videoPlaceholder = document.getElementById("video_placeholder");
  if (videoPlaceholder) {
    videoPlaceholder.querySelector("span").textContent = "Requesting camera access...";
  }
  
  navigator.mediaDevices
    .getUserMedia(defaultConstraints)
    .then((stream) => {
      console.log("Camera access granted, setting up video...");
      
      ui.updateLocalVideo(stream);
      
      // Update placeholder to show connecting status
      if (videoPlaceholder) {
        videoPlaceholder.querySelector("span").textContent = "Searching for a match...";
      }
      
      // Show call buttons
      const callButtons = document.getElementById("call_buttons");
      if (callButtons) {
        callButtons.classList.remove("display_none");
      }

      store.setCallState(constants.callState.CALL_AVAILABLE);
      store.setLocalStream(stream);

      // Update user info display when camera is ready
      ui.updateUserInfoDisplay();

      // 1. Join the pool
      console.log("Camera approved. Automatically joining stranger pool...");
      store.setAllowConnectionsFromStrangers(true);
      wss.changeStrangerConnectionStatus({ status: true });

      // 2. Immediately try to find a partner
      console.log("...and immediately searching for a partner.");
      strangerUtils.getStrangerSocketIdAndConnect(constants.callType.VIDEO_STRANGER);
    })
    .catch((err) => {
      console.log("error occured when trying to get an access to camera");
      console.error(err);
      
      // Reset placeholder text
      if (videoPlaceholder) {
        videoPlaceholder.querySelector("span").textContent = "Camera access denied";
      }
      
      // Show user info form again if camera access fails
      document.getElementById("main_container").classList.add("display_none");
      document.getElementById("user_info_form_container").classList.remove("display_none");
      alert("Camera access is required. Please allow camera access to continue.");
    });
};

const createPeerConnection = () => {
  peerConection = new RTCPeerConnection(configuration);

  dataChannel = peerConection.createDataChannel("chat");

  peerConection.ondatachannel = (event) => {
    const dataChannel = event.channel;
    dataChannel.onopen = () => {};
    dataChannel.onmessage = (event) => {
      const message = JSON.parse(event.data);
      ui.appendMessage(message);
    };
  };

  peerConection.onicecandidate = (event) => {
    if (event.candidate) {
      wss.sendDataUsingWebRTCSignaling({
        connectedUserSocketId: connectedUserDetails.socketId,
        type: constants.webRTCSignaling.ICE_CANDIDATE,
        candidate: event.candidate,
      });
    }
  };

  peerConection.onconnectionstatechange = (event) => {
    if (peerConection.connectionState === "connected") {
      console.log("succesfully connected with other peer");
    }
  };

  const remoteStream = new MediaStream();
  store.setRemoteStream(remoteStream);
  // Don't update video immediately - wait for tracks
  
  peerConection.ontrack = (event) => {
    console.log("Received remote track:", event.track.kind, event.track.id);
    const remoteStream = store.getState().remoteStream;
    
    if (!remoteStream) {
      console.error("Remote stream not found in store!");
      return;
    }
    
    // Add track to stream
    remoteStream.addTrack(event.track);
    console.log("Added track to remote stream. Stream now has", remoteStream.getTracks().length, "tracks");
    
    const remoteVideo = document.getElementById("remote_video");
    const videoPlaceholder = document.getElementById("video_placeholder");
    
    if (!remoteVideo) {
      console.error("Remote video element not found!");
      return;
    }
    
    // Set srcObject immediately - don't wait for debounce
    remoteVideo.srcObject = remoteStream;
    console.log("Set remote video srcObject with", remoteStream.getTracks().length, "tracks");
    
    // Make video visible
    remoteVideo.classList.remove("display_none");
    remoteVideo.style.display = "";
    
    // Hide placeholder if we have video track
    if (videoPlaceholder && remoteStream.getVideoTracks().length > 0) {
      videoPlaceholder.classList.add("display_none");
      console.log("Hiding video placeholder, showing remote video");
    }
    
    // Play video - handle it properly
    const playVideo = () => {
      if (!remoteVideo.srcObject) {
        console.log("No srcObject, skipping play");
        return;
      }
      
      const playPromise = remoteVideo.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            console.log("Remote video playing successfully");
            console.log("Video dimensions:", remoteVideo.videoWidth, "x", remoteVideo.videoHeight);
            console.log("Video readyState:", remoteVideo.readyState);
          })
          .catch(err => {
            console.error("Error playing remote video:", err.name, err.message);
            // Retry after a short delay if not aborted
            if (err.name !== 'AbortError' && err.name !== 'NotAllowedError') {
              setTimeout(() => {
                playVideo();
              }, 500);
            }
          });
      }
    };
    
    // Try playing immediately
    if (remoteVideo.readyState >= 2) {
      playVideo();
    } else {
      // Wait for metadata
      const onLoadedMetadata = () => {
        console.log("Video metadata loaded, readyState:", remoteVideo.readyState);
        playVideo();
      };
      
      remoteVideo.addEventListener('loadedmetadata', onLoadedMetadata, { once: true });
      remoteVideo.addEventListener('canplay', () => {
        console.log("Video can play");
        playVideo();
      }, { once: true });
      
      // Fallback: try playing after timeout
      setTimeout(() => {
        if (remoteVideo.readyState >= 1) {
          playVideo();
        }
      }, 2000);
    }
    
    // Log stream info
    const tracks = remoteStream.getTracks();
    console.log("Remote stream tracks:", tracks.map(t => `${t.kind}:${t.id} (enabled: ${t.enabled}, readyState: ${t.readyState})`));
  };

  if (
    connectedUserDetails.callType === constants.callType.VIDEO_PERSONAL_CODE ||
    connectedUserDetails.callType === constants.callType.VIDEO_STRANGER
  ) {
    const localStream = store.getState().localStream;
    for (const track of localStream.getTracks()) {
      peerConection.addTrack(track, localStream);
    }
  }
};

export const sendMessageUsingDataChannel = (message) => {
  const stringifiedMessage = JSON.stringify(message);
  dataChannel.send(stringifiedMessage);
};

export const sendPreOffer = (callType, calleePersonalCode) => {
  // Ensure we're in a clean state before starting a new connection
  const remoteVideo = document.getElementById("remote_video");
  const videoPlaceholder = document.getElementById("video_placeholder");
  
  if (remoteVideo) {
    remoteVideo.srcObject = null;
    remoteVideo.classList.add("display_none");
    remoteVideo.pause();
    remoteVideo.load(); // Reset video element
  }
  if (videoPlaceholder) {
    videoPlaceholder.classList.remove("display_none");
    const span = videoPlaceholder.querySelector("span");
    if (span) {
      span.textContent = "Connecting...";
    }
  }
  
  // Reset remote stream
  store.setRemoteStream(null);
  
  connectedUserDetails = {
    callType,
    socketId: calleePersonalCode,
  };
  
  if (
    callType === constants.callType.CHAT_STRANGER ||
    callType === constants.callType.VIDEO_STRANGER
  ) {
    const data = {
      callType,
      calleePersonalCode,
    };
    wss.sendPreOffer(data);
  }
};

export const handlePreOffer = (data) => {
  const { callType, callerSocketId } = data;

  if (!checkCallPossibility(callType)) {
    return sendPreOfferAnswer(constants.preOfferAnswer.CALL_UNAVAILABLE, callerSocketId)
  }

  connectedUserDetails = {
    socketId: callerSocketId,
    callType,
  };

  store.setCallState(constants.callState.CALL_UNAVAILABLE);

  if (
    callType === constants.callType.CHAT_STRANGER ||
    callType === constants.callType.VIDEO_STRANGER
  ) {
    // Ensure main container is visible
    const mainContainer = document.getElementById("main_container");
    if (mainContainer && mainContainer.classList.contains("display_none")) {
      mainContainer.classList.remove("display_none");
    }
    
    // Don't create peer connection here - wait for the offer from the caller
    // The caller will create the connection and send the offer
    sendPreOfferAnswer(constants.preOfferAnswer.CALL_ACCEPTED);
    
    console.log("Auto-accepting call, waiting for offer from caller.");
    
    // Update UI to show we're connecting
    const videoPlaceholder = document.getElementById("video_placeholder");
    if (videoPlaceholder) {
      const span = videoPlaceholder.querySelector("span");
      if (span) {
        span.textContent = "Connecting...";
      }
    }
    
    // Show call buttons
    const callButtons = document.getElementById("call_buttons");
    if (callButtons) {
      callButtons.classList.remove("display_none");
    }
  }
};

const sendPreOfferAnswer = (preOfferAnswer, callerSocketId = null) => {
  const socketId = callerSocketId 
    ? callerSocketId 
    : connectedUserDetails.socketId;
  const data = {
    callerSocketId: socketId,
    preOfferAnswer,
  };
  ui.removeAllDialogs();
  wss.sendPreOfferAnswer(data);
};

export const handlePreOfferAnswer = (data) => {
  const { preOfferAnswer } = data;

  ui.removeAllDialogs();

  if (preOfferAnswer === constants.preOfferAnswer.CALLEE_NOT_FOUND) {
    setIncomingCallsAvailable();
  }

  if (preOfferAnswer === constants.preOfferAnswer.CALL_UNAVAILABLE) {
    setIncomingCallsAvailable();
    ui.showInfoDialog(preOfferAnswer);
  }

  if (preOfferAnswer === constants.preOfferAnswer.CALL_REJECTED) {
    setIncomingCallsAvailable();
    ui.showInfoDialog(preOfferAnswer);
  }

  if (preOfferAnswer === constants.preOfferAnswer.CALL_ACCEPTED) {
    console.log("Call accepted, creating peer connection.");
    
    // Ensure main container is visible
    const mainContainer = document.getElementById("main_container");
    if (mainContainer && mainContainer.classList.contains("display_none")) {
      mainContainer.classList.remove("display_none");
    }
    
    // Show call buttons
    const callButtons = document.getElementById("call_buttons");
    if (callButtons) {
      callButtons.classList.remove("display_none");
    }

    createPeerConnection();
    sendWebRTCOffer();
    
    // Note: Remote video will be shown when tracks are received via ontrack handler
  }
};

const sendWebRTCOffer = async () => {
  const offer = await peerConection.createOffer();
  await peerConection.setLocalDescription(offer);
  wss.sendDataUsingWebRTCSignaling({
    connectedUserSocketId: connectedUserDetails.socketId,
    type: constants.webRTCSignaling.OFFER,
    offer: offer,
  });
};

export const handleWebRTCOffer = async (data) => {
  // Robust handling with a one-time retry to recover from transient signaling state issues
  const tryHandleOffer = async (retriesLeft = 1) => {
    try {
      // If peer connection doesn't exist, create it now (we're the receiver)
      if (!peerConection) {
        console.log("Creating peer connection as receiver (callee)");
        createPeerConnection();
      }

      // If connection is in a bad state, reset it before proceeding
      if (peerConection.signalingState !== 'stable' && peerConection.signalingState !== 'have-local-offer') {
        console.warn("Peer connection state is:", peerConection.signalingState, "- resetting");
        if (peerConection) {
          peerConection.close();
          peerConection = null;
          createPeerConnection();
        }
      }

      await peerConection.setRemoteDescription(data.offer);
      const answer = await peerConection.createAnswer();
      await peerConection.setLocalDescription(answer);
      wss.sendDataUsingWebRTCSignaling({
        connectedUserSocketId: connectedUserDetails.socketId,
        type: constants.webRTCSignaling.ANSWER,
        answer: answer,
      });
      console.log("Sent answer to caller");
    } catch (error) {
      console.error("Error handling WebRTC offer:", error);
      if (retriesLeft > 0) {
        console.log("Retrying offer handling after reset...");
        if (peerConection) {
          try { peerConection.close(); } catch(e){}
          peerConection = null;
        }
        // Small delay to allow resources to free
        await new Promise(res => setTimeout(res, 150));
        createPeerConnection();
        return tryHandleOffer(retriesLeft - 1);
      }
      // Final fallback: ensure peer connection is closed
      if (peerConection) {
        try { peerConection.close(); } catch(e){}
        peerConection = null;
      }
    }
  };

  return tryHandleOffer();
};

export const handleWebRTCAnswer = async (data) => {
  console.log("handling webRTC Answer, current state:", peerConection ? peerConection.signalingState : 'no connection');
  try {
    if (!peerConection) {
      console.error("No peer connection exists when receiving answer");
      return;
    }

    // Attempt to set remote description with a one-time recovery retry
    try {
      if (peerConection.signalingState === 'have-local-offer') {
        await peerConection.setRemoteDescription(data.answer);
        console.log("Set remote description successfully, new state:", peerConection.signalingState);
      } else if (peerConection.signalingState === 'stable') {
        console.log("Connection state is stable - checking if we already have remote description");
        if (!peerConection.remoteDescription) {
          console.log("Setting remote description even though state is stable (recovery attempt)");
          await peerConection.setRemoteDescription(data.answer);
        } else {
          console.log("Remote description already set, connection may already be established");
        }
      } else {
        console.warn("Cannot set remote description, current state:", peerConection.signalingState);
        if (peerConection.signalingState === 'closed') {
          console.log("Connection closed, resetting...");
          try { peerConection.close(); } catch (e) {}
          peerConection = null;
          if (connectedUserDetails && connectedUserDetails.socketId) {
            createPeerConnection();
            sendWebRTCOffer();
          }
        }
      }
    } catch (err) {
      console.error("Failed setting remote description for answer, retrying:", err);
      // Retry once: recreate and try to set again
      try {
        if (peerConection) { try { peerConection.close(); } catch(e){}; peerConection = null; }
        await new Promise(res => setTimeout(res, 150));
        createPeerConnection();
        if (connectedUserDetails && connectedUserDetails.socketId) {
          // If we were the caller, re-send offer
          if (peerConection && peerConection.signalingState === 'stable') {
            // nothing to do
          }
        }
        // Try to set remote description again if possible
        if (peerConection) {
          await peerConection.setRemoteDescription(data.answer);
          console.log("Retry: set remote description succeeded");
        }
      } catch (err2) {
        console.error("Retry failed to set remote description:", err2);
      }
    }
  } catch (error) {
    console.error("Error handling WebRTC answer:", error);
  }
};

export const handleWebRTCCandidate = async (data) => {
  try {
    await peerConection.addIceCandidate(data.candidate);
  } catch (err) {
    console.error(
      "error occured when trying to add received ice candidate",
      err
    );
  }
};

let screenSharingStream;

export const switchBetweenCameraAndScreenSharing = async (
  screenSharingActive
) => {
  if (screenSharingActive) {
    const localStream = store.getState().localStream;
    const senders = peerConection.getSenders();
    const sender = senders.find((s) => s.track.kind === localStream.getVideoTracks()[0].kind);
    if (sender) {
      sender.replaceTrack(localStream.getVideoTracks()[0]);
    }
    store.getState().screenSharingStream.getTracks().forEach((t) => t.stop());
    store.setScreenSharingActive(!screenSharingActive);
    ui.updateLocalVideo(localStream);
  } else {
    try {
      screenSharingStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      store.setScreenSharingStream(screenSharingStream);
      const senders = peerConection.getSenders();
      const sender = senders.find((s) => s.track.kind === screenSharingStream.getVideoTracks()[0].kind);
      if (sender) {
        sender.replaceTrack(screenSharingStream.getVideoTracks()[0]);
      }
      store.setScreenSharingActive(!screenSharingActive);
      ui.updateLocalVideo(screenSharingStream);
    } catch (err) {
      console.error("error occured when trying to get screen sharing stream", err);
    }
  }
};


// hangup

// --- MODIFIED 'handleHangUp' ---
// Added 'resetToStartPage' parameter
export const handleHangUp = (resetToStartPage = true) => {
  // If there is no connected peer yet, just reset UI/state safely
  if (!connectedUserDetails || !connectedUserDetails.socketId) {
    closePeerConnectionAndResetState(resetToStartPage);
    return;
  }

  try {
    const data = { connectedUserSocketId: connectedUserDetails.socketId };
    wss.sendUserHangedUp(data);
  } catch (e) {
    console.warn("sendUserHangedUp failed or was unnecessary", e);
  }

  closePeerConnectionAndResetState(resetToStartPage); // Pass parameter
};
// --- END OF MODIFICATION ---

export const handleConnectedUserHangedUp = () => {
  console.log("Remote user hung up. Cleaning up and searching for next partner...");
  // When the other person hangs up, do not go back to start page; auto-search next
  closePeerConnectionAndResetState(false);
  // Small delay to allow cleanup before re-entering matchmaking
  setTimeout(() => {
    strangerUtils.getStrangerSocketIdAndConnect(constants.callType.VIDEO_STRANGER);
  }, 250);
};

// --- MODIFIED 'closePeerConnectionAndResetState' ---
// Added 'resetToStartPage' parameter
const closePeerConnectionAndResetState = (resetToStartPage = true) => {
  if (peerConection) {
    peerConection.close();
    peerConection = null;
  }

  if (store.getState().localStream) {
      store.getState().localStream.getVideoTracks()[0].enabled = true;
      store.getState().localStream.getAudioTracks()[0].enabled = true;
  }

  // Reset video placeholders
  const videoPlaceholder = document.getElementById("video_placeholder");
  const remoteVideo = document.getElementById("remote_video");
  
  if (videoPlaceholder) {
    videoPlaceholder.classList.remove("display_none");
  }
  if (remoteVideo) {
    remoteVideo.classList.add("display_none");
    // Clear srcObject and reset video element state
    remoteVideo.srcObject = null;
    remoteVideo.pause();
    remoteVideo.load();
  }
  
  // Clear remote stream from store
  store.setRemoteStream(null);
  
  // Hide remote user info display
  const remoteUserInfoDisplay = document.getElementById("remote_user_info_display");
  if (remoteUserInfoDisplay) {
    remoteUserInfoDisplay.classList.add("display_none");
  }
  
  // Clear remote user info from store
  store.setRemoteUserInfo(null);
  // Clear chat area and input
  try {
    ui.clearMessenger();
    const inputEl = document.getElementById("new_message_input");
    if (inputEl) inputEl.value = "";
  } catch (e) {}
  
  // --- ADDED CONDITIONAL LOGIC ---
  if (resetToStartPage) {
    console.log("Resetting to landing page.");
    
    // Hide main container and form
    const mainContainer = document.getElementById("main_container");
    const formContainer = document.getElementById("user_info_form_container");
    const landingPage = document.getElementById("landing_page");
    
    if (mainContainer) {
      mainContainer.classList.add("display_none");
    }
    if (formContainer) {
      formContainer.classList.add("display_none");
    }
    if (landingPage) {
      landingPage.classList.remove("display_none");
      landingPage.removeAttribute("style");
    }
    
    // Hide call buttons
    const callButtons = document.getElementById("call_buttons");
    if (callButtons) {
      callButtons.classList.add("display_none");
    }
    
    // Stop local stream
    if (store.getState().localStream) {
      store.getState().localStream.getTracks().forEach(track => track.stop());
      store.setLocalStream(null);
    }
    
    // Reset user info (optional - so they can reconnect with different info)
    // store.setUserInfo(null);
  } else {
    console.log("Resetting for next call (not returning to start).");
    // Keep call buttons visible, just show placeholder
  }
  // --- END OF CONDITIONAL LOGIC ---
  
  setIncomingCallsAvailable();
  connectedUserDetails = null;
};
// --- END OF MODIFICATION ---

const checkCallPossibility = (callType) => {
  const state = store.getState();

  // If this is a stranger call and the user allows stranger connections,
  // accept even if callState is CALL_UNAVAILABLE. This is needed because
  // when searching for strangers the client sets CALL_UNAVAILABLE to avoid
  // personal-code dialogs but should still accept stranger pre-offers.
  if (
    callType === constants.callType.CHAT_STRANGER ||
    callType === constants.callType.VIDEO_STRANGER
  ) {
    return !!state.allowConnectionsFromStrangers;
  }

  // For personal-code calls require explicit availability
  return state.callState === constants.callState.CALL_AVAILABLE;
};

const setIncomingCallsAvailable = () => {
  const localStream = store.getState().localStream;
  if(localStream) {
    store.setCallState(constants.callState.CALL_AVAILABLE);
  } else {
    store.setCallState(constants.callState.CALL_AVAILABLE_ONLY_CHAT)
  }
};