import * as store from "./store.js";
import * as wss from "./wss.js";
import * as webRTCHandler from "./webRTCHandler.js";
import * as constants from "./constants.js";
import * as ui from "./ui.js";
import * as recordingUtils from "./recordingUtils.js";
import * as strangerUtils from "./strangerUtils.js";

// Initialize page state - show landing page, hide others
document.addEventListener("DOMContentLoaded", () => {
  console.log("Page loaded, initializing...");
  
  // Ensure landing page is visible and others are hidden
  const landingPage = document.getElementById("landing_page");
  const formContainer = document.getElementById("user_info_form_container");
  const mainContainer = document.getElementById("main_container");
  
  // Ensure proper initial state: hide form and main container, show landing page
  if (formContainer) {
    formContainer.classList.add("display_none");
    console.log("Form container hidden");
  }
  
  if (mainContainer) {
    mainContainer.classList.add("display_none");
    console.log("Main container hidden");
  }
  
  // Show landing page (ensure it's visible)
  if (landingPage) {
    landingPage.classList.remove("display_none");
    console.log("Landing page shown");
  } else {
    console.error("Landing page element not found!");
  }
  
  // Setup landing page button handler
  const landingConnectButton = document.getElementById("landing_connect_button");
  if (landingConnectButton) {
    landingConnectButton.addEventListener("click", () => {
      console.log("Landing page 'Get Connected' button clicked");
      // Hide landing page, show user info form
      const landingPage = document.getElementById("landing_page");
      const formContainer = document.getElementById("user_info_form_container");
      
      if (landingPage) {
        landingPage.classList.add("display_none");
        console.log("Landing page hidden");
      }
      
      if (formContainer) {
        formContainer.classList.remove("display_none");
        console.log("Form container shown - class removed:", !formContainer.classList.contains("display_none"));
        
        // Verify it's actually visible
        setTimeout(() => {
          const computedStyle = window.getComputedStyle(formContainer);
          console.log("Form container computed display:", computedStyle.display);
          console.log("Form container visible:", computedStyle.display !== "none");
        }, 100);
      }
    });
  } else {
    console.error("Landing connect button not found!");
  }
  
  // Setup form handlers
  setupFormHandlers();
});

// initialization of socketIO connection
const socket = io("/");
wss.registerSocketEvents(socket);

// Theme toggle with persistence
const bodyEl = document.body;
const themeToggleBtn = document.getElementById("theme_toggle");
const savedTheme = localStorage.getItem("theme");
if (savedTheme === "light") {
  bodyEl.classList.add("light-theme");
  if (themeToggleBtn) themeToggleBtn.textContent = "☀️";
}
if (themeToggleBtn) {
  themeToggleBtn.addEventListener("click", () => {
    const isLight = bodyEl.classList.toggle("light-theme");
    localStorage.setItem("theme", isLight ? "light" : "dark");
    themeToggleBtn.textContent = isLight ? "☀️" : "🌙";
  });
}

// Wait for DOM to be ready before setting up form handlers  
// (Note: This might run after the first DOMContentLoaded, so we check if already loaded)
const setupFormHandlers = () => {
  // User info form submit handler
  const formSubmitButton = document.getElementById("form_submit_button");
  const userNameInput = document.getElementById("user_name_input");
  const userKeywordsInput = document.getElementById("user_keywords_input");

  // Log element availability
  console.log("Form elements:", {
    formSubmitButton: !!formSubmitButton,
    userNameInput: !!userNameInput,
    userKeywordsInput: !!userKeywordsInput
  });

  const submitUserInfoForm = () => {
  try {
    console.log("Form submit triggered");
    
    const name = userNameInput ? userNameInput.value.trim() : "";
    const keywordsStr = userKeywordsInput ? userKeywordsInput.value.trim() : "";
    
    console.log("Form values:", { name, keywordsStr });
    
    if (!name || !keywordsStr) {
      alert("Please fill in both your name and keywords!");
      return;
    }
    
    // Parse keywords (split by comma and trim)
    const keywords = keywordsStr.split(',').map(k => k.trim().toLowerCase()).filter(k => k.length > 0);
    
    if (keywords.length === 0) {
      alert("Please enter at least one keyword!");
      return;
    }
    
    console.log("User info submitted:", { name, keywords });
    
    // Store user info and send to server
    store.setUserInfo({ name, keywords });
    
    // Check if socket is connected before sending
    const socketId = store.getState().socketId;
    console.log("Socket ID:", socketId);
    
    if (socketId) {
      wss.sendUserInfo({ name, keywords });
    } else {
      console.warn("Socket not connected yet, will send user info when connected");
      // Store temporarily and send when socket connects
      setTimeout(() => {
        if (store.getState().socketId) {
          wss.sendUserInfo({ name, keywords });
        }
      }, 1000);
    }
    
    // Hide form, show main container
    const formContainer = document.getElementById("user_info_form_container");
    const mainContainer = document.getElementById("main_container");
    
    if (!formContainer) {
      console.error("Form container not found!");
      return;
    }
    if (!mainContainer) {
      console.error("Main container not found!");
      return;
    }
    
    console.log("Switching to main container");
    formContainer.classList.add("display_none");
    mainContainer.classList.remove("display_none");
    
    // Update user info display above local video
    ui.updateUserInfoDisplay();
    
    // Ensure video placeholder is visible and show loading state
    const videoPlaceholder = document.getElementById("video_placeholder");
    if (videoPlaceholder) {
      const span = videoPlaceholder.querySelector("span");
      if (span) {
        videoPlaceholder.classList.remove("display_none");
        span.textContent = "Requesting camera access...";
      } else {
        console.error("Video placeholder span not found");
      }
    } else {
      console.error("Video placeholder not found");
    }
    
    // Ensure remote video is hidden initially
    const remoteVideo = document.getElementById("remote_video");
    if (remoteVideo) {
      remoteVideo.classList.add("display_none");
    }
    
    // Ensure message input is visible (it should be visible by default, but make sure)
    const newMessageContainer = document.getElementById("new_message");
    if (newMessageContainer && newMessageContainer.classList.contains("display_none")) {
      newMessageContainer.classList.remove("display_none");
    }
    
    // Ensure call buttons are hidden initially (will show after camera access)
    const callButtons = document.getElementById("call_buttons");
    if (callButtons) {
      callButtons.classList.add("display_none");
    }
    
    console.log("Calling getLocalPreview");
    // Now ask for camera/mic and start connecting
    webRTCHandler.getLocalPreview();
  } catch (error) {
    console.error("Error in submitUserInfoForm:", error);
    alert("An error occurred. Please check the console for details.");
  }
};

  if (formSubmitButton) {
    formSubmitButton.addEventListener("click", (e) => {
      e.preventDefault();
      submitUserInfoForm();
    });
  } else {
    console.error("Form submit button not found!");
  }

  // Also handle form submission via Enter key or form submit event
  const userInfoForm = document.getElementById("user_info_form");
  if (userInfoForm) {
    userInfoForm.addEventListener("submit", (e) => {
      e.preventDefault();
      submitUserInfoForm();
    });
  }

  // Support Enter key in form inputs
  if (userNameInput && userKeywordsInput) {
    const handleEnterKey = (event, nextInput) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (nextInput) {
          nextInput.focus();
        } else {
          submitUserInfoForm();
        }
      }
    };
    
    userNameInput.addEventListener("keydown", (e) => handleEnterKey(e, userKeywordsInput));
    userKeywordsInput.addEventListener("keydown", (e) => handleEnterKey(e, null));
  }
};

// setupFormHandlers will be called from the main DOMContentLoaded handler

// event listeners for video call buttons (These are for in-call)
// These are set up after DOM is loaded to ensure elements exist

const setupVideoCallListeners = () => {
  const micButton = document.getElementById("mic_button");
  if (micButton) {
    micButton.addEventListener("click", () => {
      const localStream = store.getState().localStream;
      if (localStream && localStream.getAudioTracks().length > 0) {
        const micEnabled = localStream.getAudioTracks()[0].enabled;
        localStream.getAudioTracks()[0].enabled = !micEnabled;
        ui.updateMicButton(micEnabled);
      }
    });
  }

  const cameraButton = document.getElementById("camera_button");
  if (cameraButton) {
    cameraButton.addEventListener("click", () => {
      const localStream = store.getState().localStream;
      if (localStream && localStream.getVideoTracks().length > 0) {
        const cameraEnabled = localStream.getVideoTracks()[0].enabled;
        localStream.getVideoTracks()[0].enabled = !cameraEnabled;
        ui.updateCameraButton(cameraEnabled);
      }
    });
  }

  const switchForScreenSharingButton = document.getElementById("screen_sharing_button");
  if (switchForScreenSharingButton) {
    switchForScreenSharingButton.addEventListener("click", () => {
      const screenSharingActive = store.getState().screenSharingActive;
      webRTCHandler.switchBetweenCameraAndScreenSharing(screenSharingActive);
    });
  }

  // messenger
  const newMessageInput = document.getElementById("new_message_input");
  if (newMessageInput) {
    newMessageInput.addEventListener("keydown", (event) => {
      console.log("change occured");
      const key = event.key;

      if (key === "Enter") {
        webRTCHandler.sendMessageUsingDataChannel(event.target.value);
        ui.appendMessage(event.target.value, true);
        newMessageInput.value = "";
      }
    });
  }

  const sendMessageButton = document.getElementById("send_message_button");
  if (sendMessageButton) {
    sendMessageButton.addEventListener("click", () => {
      const message = newMessageInput ? newMessageInput.value : "";
      if (message) {
        webRTCHandler.sendMessageUsingDataChannel(message);
        ui.appendMessage(message, true);
        if (newMessageInput) newMessageInput.value = "";
      }
    });
  }

  // recording
  const startRecordingButton = document.getElementById("start_recording_button");
  if (startRecordingButton) {
    startRecordingButton.addEventListener("click", () => {
      recordingUtils.startRecording();
      ui.showRecordingPanel();
    });
  }

  const stopRecordingButton = document.getElementById("stop_recording_button");
  if (stopRecordingButton) {
    stopRecordingButton.addEventListener("click", () => {
      recordingUtils.stopRecording();
      ui.resetRecordingButtons();
    });
  }

  const pauseRecordingButton = document.getElementById("pause_recording_button");
  if (pauseRecordingButton) {
    pauseRecordingButton.addEventListener("click", () => {
      recordingUtils.pauseRecording();
      ui.switchRecordingButton(true);
    });
  }

  const resumRecordingButton = document.getElementById("resume_recording_button");
  if (resumRecordingButton) {
    resumRecordingButton.addEventListener("click", () => {
      recordingUtils.resumeRecording();
      ui.switchRecordingButton();
    });
  }

  // hang up
  const hangUpButton = document.getElementById("hang_up_button");
  if (hangUpButton) {
    hangUpButton.addEventListener("click", () => {
      // Pass 'true' to reset to the start page
      webRTCHandler.handleHangUp(true); 
    });
  }

  const hangUpChatButton = document.getElementById("finish_chat_call_button");
  if (hangUpChatButton) {
    hangUpChatButton.addEventListener("click", () => {
      // Pass 'true' to reset to the start page
      webRTCHandler.handleHangUp(true); 
    });
  }

  // Next button listener
  const nextButton = document.getElementById("next_button");
  if (nextButton) {
    nextButton.addEventListener("click", () => {
      console.log("Next button clicked.");
      
      // Clear chat UI immediately
      try {
        ui.clearMessenger();
        const inputEl = document.getElementById("new_message_input");
        if (inputEl) inputEl.value = "";
      } catch (e) {
        console.warn("Failed to clear chat on Next", e);
      }

      // Update placeholder to show we're searching
      const videoPlaceholder = document.getElementById("video_placeholder");
      const remoteVideo = document.getElementById("remote_video");
      
      if (videoPlaceholder) {
        videoPlaceholder.classList.remove("display_none");
        const span = videoPlaceholder.querySelector("span");
        if (span) {
          span.textContent = "Searching for next match...";
        }
      }
      if (remoteVideo) {
        remoteVideo.classList.add("display_none");
      }

      // 1. Hang up the current call, but pass 'false' to NOT reset to start page
      webRTCHandler.handleHangUp(false);
      
      // 2. Immediately search for a new partner
      console.log("Searching for next partner (delayed to avoid race).");
      // Small delay to allow hangup cleanup before re-entering matchmaking
      setTimeout(() => {
        strangerUtils.getStrangerSocketIdAndConnect(constants.callType.VIDEO_STRANGER);
      }, 250);
    });
  }
};

// Set up video call listeners after DOM is loaded
document.addEventListener("DOMContentLoaded", () => {
  setupVideoCallListeners();
});