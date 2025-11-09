const express = require("express");
const http = require("http");

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = require("socket.io")(server);

app.use(express.static("public"));

app.get("/", (req, res) => {
  res.sendFile(__dirname + "/public/index.html");
});

let connectedPeers = [];
let connectedPeersStrangers = [];
let waitingQueue = [];
let userData = {}; // { socketId: { name, keywords: [], joinedAt, waitingSince } }
let recentConnections = {}; // { socketId: { partnerId, disconnectedAt } } - track recent disconnects

// Helper function to check if two users recently disconnected (within 5 seconds)
function wereRecentlyConnected(userId1, userId2) {
  const now = Date.now();
  const recent1 = recentConnections[userId1];
  const recent2 = recentConnections[userId2];
  
  if (recent1 && recent1.partnerId === userId2 && (now - recent1.disconnectedAt) < 5000) {
    return true;
  }
  if (recent2 && recent2.partnerId === userId1 && (now - recent2.disconnectedAt) < 5000) {
    return true;
  }
  return false;
}

// Clean up old recent connections (older than 10 seconds)
setInterval(() => {
  const now = Date.now();
  for (const userId in recentConnections) {
    if (now - recentConnections[userId].disconnectedAt > 10000) {
      delete recentConnections[userId];
    }
  }
}, 5000);

// Helper function to check if two users have matching keywords
function hasMatchingKeywords(keywords1, keywords2) {
  if (!keywords1 || !keywords2 || keywords1.length === 0 || keywords2.length === 0) {
    return false;
  }
  const set1 = new Set(keywords1.map(k => k.toLowerCase()));
  return keywords2.some(k => set1.has(k.toLowerCase()));
}

// Find a partner for a given requester.
// Priority: immediate match if keywords overlap. Otherwise, if either side
// has waited >= 5s, allow a random match.
function findPartnerForUser(requesterId) {
  const requesterData = userData[requesterId];
  if (!requesterData) return null;

  const now = Date.now();
  const requesterWaitingTime = now - (requesterData.waitingSince || requesterData.joinedAt || now);

  // Ensure requester is still eligible
  if (!connectedPeers.includes(requesterId) || !connectedPeersStrangers.includes(requesterId)) {
    waitingQueue = waitingQueue.filter(id => id !== requesterId);
    return null;
  }

  // Iterate over waitingQueue to find best match
  for (let i = 0; i < waitingQueue.length; i++) {
    const candidateId = waitingQueue[i];
    if (candidateId === requesterId) continue;

    // Candidate must still be connected and allow strangers
    if (!connectedPeers.includes(candidateId) || !connectedPeersStrangers.includes(candidateId)) {
      waitingQueue = waitingQueue.filter(id => id !== candidateId);
      continue;
    }

    const candidateData = userData[candidateId];
    if (!candidateData) {
      // No info yet, skip for now
      continue;
    }

    // Skip if these users were recently connected (prevents immediate reconnection)
    if (wereRecentlyConnected(requesterId, candidateId)) {
      console.log(`Skipping ${requesterId} <-> ${candidateId}: recently connected`);
      continue;
    }

    const candidateWaitingTime = now - (candidateData.waitingSince || candidateData.joinedAt || now);

    // If keywords match — connect immediately
    if (hasMatchingKeywords(requesterData.keywords || [], candidateData.keywords || [])) {
      waitingQueue = waitingQueue.filter(id => id !== requesterId && id !== candidateId);
      return candidateId;
    }

    // If either has waited more than 5s, allow a random match
    if (requesterWaitingTime >= 5000 || candidateWaitingTime >= 5000) {
      waitingQueue = waitingQueue.filter(id => id !== requesterId && id !== candidateId);
      return candidateId;
    }
  }

  return null;
}

// Matching loop - pair up waiting users every second to cover edge cases
setInterval(() => {
  if (waitingQueue.length < 2) return;

  const now = Date.now();
  const processed = new Set();

  // Clean up invalid users from queue first
  waitingQueue = waitingQueue.filter(id => {
    if (!connectedPeers.includes(id) || !connectedPeersStrangers.includes(id)) {
      console.log(`Removing invalid user ${id} from queue`);
      return false;
    }
    return true;
  });

  if (waitingQueue.length < 2) return;

  // Try to greedily match users
  for (let i = 0; i < waitingQueue.length; i++) {
    const userA = waitingQueue[i];
    if (processed.has(userA)) continue;

    // Skip if no longer eligible
    if (!connectedPeers.includes(userA) || !connectedPeersStrangers.includes(userA)) {
      waitingQueue = waitingQueue.filter(id => id !== userA);
      continue;
    }

    const partner = findPartnerForUser(userA);
    if (partner) {
      const user1Data = userData[userA];
      const matchData = userData[partner];

      io.to(userA).emit("stranger-socket-id", {
        randomStrangerSocketId: partner,
        partnerInfo: matchData ? { name: matchData.name, keywords: matchData.keywords } : null
      });
      io.to(partner).emit("stranger-socket-id", {
        randomStrangerSocketId: userA,
        partnerInfo: user1Data ? { name: user1Data.name, keywords: user1Data.keywords } : null
      });

      processed.add(userA);
      processed.add(partner);
      console.log(`Background match: ${userA} with ${partner}`);
    }
  }

  // Log queue status periodically
  if (waitingQueue.length > 0) {
    console.log(`Queue status: ${waitingQueue.length} users waiting`);
  }
}, 1000);

io.on("connection", (socket) => {
  connectedPeers.push(socket.id);

  // --- THIS BLOCK IS REQUIRED ---
  socket.on("pre-offer", (data) => {
    console.log("pre-offer-came");
    const { calleePersonalCode, callType } = data;
    console.log(calleePersonalCode);
    console.log(connectedPeers);
    const connectedPeer = connectedPeers.find(
      (peerSocketId) => peerSocketId === calleePersonalCode
    );

    console.log(connectedPeer);

    if (connectedPeer) {
      const data = {
        callerSocketId: socket.id,
        callType,
      };
      console.log(`Forwarding pre-offer from ${socket.id} to ${calleePersonalCode}`);
      
      // Remove both users from waiting queue since they're connecting
      waitingQueue = waitingQueue.filter(id => id !== socket.id && id !== calleePersonalCode);
      console.log(`Removed ${socket.id} and ${calleePersonalCode} from queue (connecting)`);
      
      io.to(calleePersonalCode).emit("pre-offer", data);
    } else {
      const data = {
        preOfferAnswer: "CALLEE_NOT_FOUND",
      };
      io.to(socket.id).emit("pre-offer-answer", data);
    }
  });

  // --- THIS BLOCK IS ALSO REQUIRED ---
  socket.on("pre-offer-answer", (data) => {
    const { callerSocketId } = data;

    const connectedPeer = connectedPeers.find(
      (peerSocketId) => peerSocketId === callerSocketId
    );

    if (connectedPeer) {
      console.log(`Forwarding pre-offer-answer from ${socket.id} to ${data.callerSocketId}:`, data.preOfferAnswer || data);
      io.to(data.callerSocketId).emit("pre-offer-answer", data);
    }
  });

  socket.on("webRTC-signaling", (data) => {
    const { connectedUserSocketId } = data;

    const connectedPeer = connectedPeers.find(
      (peerSocketId) => peerSocketId === connectedUserSocketId
    );

    if (connectedPeer) {
      io.to(connectedUserSocketId).emit("webRTC-signaling", data);
    }
  });

  socket.on("user-hanged-up", (data) => {
    const { connectedUserSocketId } = data;

    const connectedPeer = connectedPeers.find(
      (peerSocketId) => peerSocketId === connectedUserSocketId
    );

    if (connectedPeer) {
      io.to(connectedUserSocketId).emit("user-hanged-up");
    }

    // Track this disconnection to prevent immediate reconnection
    recentConnections[socket.id] = {
      partnerId: connectedUserSocketId,
      disconnectedAt: Date.now()
    };
    recentConnections[connectedUserSocketId] = {
      partnerId: socket.id,
      disconnectedAt: Date.now()
    };

    // Return the OTHER user (the one who was hung up on) back to waiting queue
    // This fixes the bug where the person who was skipped doesn't reconnect
    const calleeInStrangers = connectedPeersStrangers.includes(connectedUserSocketId);
    if (calleeInStrangers) {
      if (!waitingQueue.includes(connectedUserSocketId)) {
        waitingQueue.push(connectedUserSocketId);
        console.log(`Re-added ${connectedUserSocketId} to queue after being hung up on`);
      }
      // Reset waiting time when user re-enters queue
      if (userData[connectedUserSocketId]) {
        userData[connectedUserSocketId].waitingSince = Date.now();
      }
    }

    // NOTE: The person who initiated the hangup (socket.id) will be re-added 
    // to the queue by their own "get-stranger-socket-id" event when they 
    // search for next partner. We don't add them here to avoid race conditions.
  });

  // Handle user info submission
  socket.on("user-info", (data) => {
    const { name, keywords } = data;
    userData[socket.id] = {
      name: name,
      keywords: keywords || [],
      joinedAt: Date.now(),
      waitingSince: Date.now()
    };
    console.log(`User info received for ${socket.id}:`, { name, keywords });
  });

  socket.on("stranger-connection-status", (data) => {
    const { status } = data;
    if (status) {
      if (!connectedPeersStrangers.includes(socket.id)) {
        connectedPeersStrangers.push(socket.id);
        console.log(`${socket.id} enabled stranger connections`);
      }
      // Ensure not duplicated in queue
      if (!waitingQueue.includes(socket.id)) {
        waitingQueue.push(socket.id);
        console.log(`Added ${socket.id} to queue. Queue size: ${waitingQueue.length}`);
      }
      // Update waiting time
      if (userData[socket.id]) {
        userData[socket.id].waitingSince = Date.now();
      }
    } else {
      const newConnectedPeersStrangers = connectedPeersStrangers.filter(
        (peerSocketId) => peerSocketId !== socket.id
      );
      connectedPeersStrangers = newConnectedPeersStrangers;
      // Remove from waiting queue as well
      waitingQueue = waitingQueue.filter((id) => id !== socket.id);
      console.log(`${socket.id} disabled stranger connections, removed from queue`);
    }

    console.log(`Strangers pool: ${connectedPeersStrangers.length}, Queue: ${waitingQueue.length}`);
  });

  socket.on("get-stranger-socket-id", () => {
    // Verify user is still eligible (connected and allows strangers)
    if (!connectedPeers.includes(socket.id) || !connectedPeersStrangers.includes(socket.id)) {
      console.log(`User ${socket.id} requested match but is not eligible`);
      io.to(socket.id).emit("stranger-socket-id", { randomStrangerSocketId: null });
      return;
    }

    // Update waiting time when user requests a match (e.g., clicks "Next")
    if (userData[socket.id]) {
      userData[socket.id].waitingSince = Date.now();
    } else {
      // Create userData entry if missing
      userData[socket.id] = {
        name: "Anonymous",
        keywords: [],
        joinedAt: Date.now(),
        waitingSince: Date.now()
      };
    }
    
    // Ensure user is in queue (avoid duplicates)
    if (!waitingQueue.includes(socket.id)) {
      waitingQueue.push(socket.id);
      console.log(`Added ${socket.id} to waiting queue. Queue size: ${waitingQueue.length}`);
    }
    
    // Try to find a match immediately
    const partnerId = findPartnerForUser(socket.id);
    
    if (partnerId) {
      // Found a match, notify both with partner info
      const requesterData = userData[socket.id];
      const partnerData = userData[partnerId];
      
      io.to(socket.id).emit("stranger-socket-id", { 
        randomStrangerSocketId: partnerId,
        partnerInfo: partnerData ? { name: partnerData.name, keywords: partnerData.keywords } : null
      });
      io.to(partnerId).emit("stranger-socket-id", { 
        randomStrangerSocketId: socket.id,
        partnerInfo: requesterData ? { name: requesterData.name, keywords: requesterData.keywords } : null
      });
      console.log(`Immediate match: ${socket.id} with ${partnerId}`);
    } else {
      // No match found, wait for next matching cycle
      console.log(`No immediate match for ${socket.id}. Waiting in queue...`);
      io.to(socket.id).emit("stranger-socket-id", { randomStrangerSocketId: null });
    }
  });

  socket.on("disconnect", () => {
    console.log("user disconnected");

    const newConnectedPeers = connectedPeers.filter(
      (peerSocketId) => peerSocketId !== socket.id
    );

    connectedPeers = newConnectedPeers;
    //console.log(connectedPeers);

    const newConnectedPeersStrangers = connectedPeersStrangers.filter(
      (peerSocketId) => peerSocketId !== socket.id
    );
    connectedPeersStrangers = newConnectedPeersStrangers;
    waitingQueue = waitingQueue.filter((id) => id !== socket.id);
    
    // Clean up user data
    delete userData[socket.id];
  });
});

server.listen(PORT, () => {
  console.log(`listening on ${PORT}`);
});