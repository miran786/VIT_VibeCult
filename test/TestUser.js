const io = require("socket.io-client");

class TestUser {
  constructor(name, keywords, userId) {
    this.name = name;
    this.keywords = keywords;
    this.userId = userId;
    this.socket = null;
    this.socketId = null;
    this.partnerId = null;
    this.partnerInfo = null;
    this.connected = false;
    this.inCall = false;
    this.events = [];
  }

  connect(serverUrl = "http://localhost:3000") {
    return new Promise((resolve, reject) => {
      this.socket = io(serverUrl);

      this.socket.on("connect", () => {
        this.connected = true;
        this.socketId = this.socket.id;
        this.log(`Connected with socket ID: ${this.socketId}`);
        
        // Send user info
        this.socket.emit("user-info", {
          name: this.name,
          keywords: this.keywords,
        });
        
        resolve(this.socketId);
      });

      this.socket.on("connect_error", (error) => {
        this.log(`Connection error: ${error.message}`);
        reject(error);
      });

      this.socket.on("stranger-socket-id", (data) => {
        const { randomStrangerSocketId, partnerInfo } = data;
        if (randomStrangerSocketId) {
          this.partnerId = randomStrangerSocketId;
          this.partnerInfo = partnerInfo;
          this.inCall = true;
          this.log(`✅ MATCHED with ${randomStrangerSocketId} (${partnerInfo?.name || 'Unknown'})`);
          this.events.push({
            type: "matched",
            partnerId: randomStrangerSocketId,
            partnerInfo,
            timestamp: Date.now(),
          });
        } else {
          this.log(`⏳ No match found, waiting...`);
          this.events.push({
            type: "no-match",
            timestamp: Date.now(),
          });
        }
      });

      this.socket.on("pre-offer", (data) => {
        this.log(`📞 Received pre-offer from ${data.callerSocketId}`);
        // Auto-accept for testing
        this.socket.emit("pre-offer-answer", {
          callerSocketId: data.callerSocketId,
          preOfferAnswer: "CALL_ACCEPTED",
        });
      });

      this.socket.on("user-hanged-up", () => {
        this.log(`❌ Partner hung up`);
        this.inCall = false;
        const oldPartnerId = this.partnerId;
        this.partnerId = null;
        this.partnerInfo = null;
        this.events.push({
          type: "partner-hangup",
          timestamp: Date.now(),
        });
        
        // Simulate auto-reconnect behavior (like the real client does)
        setTimeout(() => {
          this.log(`🔄 Auto-searching after partner hung up...`);
          this.searchForStranger();
        }, 300);
      });

      this.socket.on("disconnect", () => {
        this.log(`Disconnected from server`);
        this.connected = false;
      });
    });
  }

  enableStrangerConnections() {
    if (!this.socket) {
      this.log("Error: Not connected");
      return;
    }
    this.socket.emit("stranger-connection-status", { status: true });
    this.log("✓ Enabled stranger connections");
  }

  searchForStranger() {
    if (!this.socket) {
      this.log("Error: Not connected");
      return;
    }
    this.log("🔍 Searching for stranger...");
    this.socket.emit("get-stranger-socket-id");
    this.events.push({
      type: "search-initiated",
      timestamp: Date.now(),
    });
  }

  hangUp() {
    if (!this.socket || !this.partnerId) {
      this.log("Error: Not in a call");
      return;
    }
    this.log(`🔴 Hanging up on ${this.partnerId}`);
    this.socket.emit("user-hanged-up", {
      connectedUserSocketId: this.partnerId,
    });
    this.inCall = false;
    const oldPartnerId = this.partnerId;
    this.partnerId = null;
    this.partnerInfo = null;
    this.events.push({
      type: "hangup",
      partnerId: oldPartnerId,
      timestamp: Date.now(),
    });
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.connected = false;
      this.log("Disconnected");
    }
  }

  log(message) {
    console.log(`[${this.name}] ${message}`);
  }

  getStatus() {
    return {
      userId: this.userId,
      name: this.name,
      keywords: this.keywords,
      socketId: this.socketId,
      connected: this.connected,
      inCall: this.inCall,
      partnerId: this.partnerId,
      partnerInfo: this.partnerInfo,
      eventCount: this.events.length,
    };
  }
}

module.exports = TestUser;
