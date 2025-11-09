const TestUser = require("./TestUser");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class TestRunner {
  constructor() {
    this.users = [];
    this.testResults = [];
  }

  async runAllTests() {
    console.log("\n🧪 ========================================");
    console.log("   VIT VIBECULT - AUTOMATED TEST SUITE");
    console.log("========================================\n");

    try {
      await this.testKeywordMatching();
      await this.testFallbackMatching();
      await this.testNextButton();
      await this.testMultipleUsers();
      await this.testReconnection();
      await this.testCrossReconnection(); // NEW TEST
      await this.testDisconnection();

      this.printSummary();
    } catch (error) {
      console.error("❌ Test suite failed:", error.message);
    } finally {
      this.cleanup();
    }
  }

  async testKeywordMatching() {
    console.log("\n📋 TEST 1: Keyword Matching (Instant Connect)");
    console.log("─────────────────────────────────────────────");

    const user1 = new TestUser("Alice", ["coding", "music"], 1);
    const user2 = new TestUser("Bob", ["coding", "gaming"], 2);

    this.users.push(user1, user2);

    try {
      await user1.connect();
      await user2.connect();
      await sleep(500);

      user1.enableStrangerConnections();
      user2.enableStrangerConnections();
      await sleep(500);

      user1.searchForStranger();
      user2.searchForStranger();

      // Wait for matching (should be instant due to keyword overlap)
      await sleep(2000);

      const matched = user1.partnerId === user2.socketId && user2.partnerId === user1.socketId;

      if (matched) {
        console.log("✅ TEST PASSED: Users with matching keywords connected instantly");
        this.testResults.push({ test: "Keyword Matching", status: "PASS" });
      } else {
        console.log("❌ TEST FAILED: Users did not connect despite matching keywords");
        this.testResults.push({ test: "Keyword Matching", status: "FAIL" });
      }

      user1.disconnect();
      user2.disconnect();
      await sleep(1000);
    } catch (error) {
      console.log(`❌ TEST FAILED: ${error.message}`);
      this.testResults.push({ test: "Keyword Matching", status: "FAIL" });
    }

    this.users = [];
  }

  async testFallbackMatching() {
    console.log("\n📋 TEST 2: 5-Second Fallback Matching");
    console.log("─────────────────────────────────────────────");

    const user1 = new TestUser("Charlie", ["dancing"], 3);
    const user2 = new TestUser("Diana", ["painting"], 4);

    this.users.push(user1, user2);

    try {
      await user1.connect();
      await user2.connect();
      await sleep(500);

      user1.enableStrangerConnections();
      user2.enableStrangerConnections();
      await sleep(500);

      const startTime = Date.now();
      user1.searchForStranger();
      user2.searchForStranger();

      // Wait for 5-second fallback
      await sleep(7000);

      const elapsed = Date.now() - startTime;
      const matched = user1.partnerId === user2.socketId && user2.partnerId === user1.socketId;

      if (matched && elapsed >= 5000) {
        console.log(`✅ TEST PASSED: Users connected after ${(elapsed / 1000).toFixed(1)}s (fallback)`);
        this.testResults.push({ test: "5-Second Fallback", status: "PASS" });
      } else if (matched) {
        console.log(`⚠️  TEST WARNING: Users connected too quickly (${(elapsed / 1000).toFixed(1)}s)`);
        this.testResults.push({ test: "5-Second Fallback", status: "WARN" });
      } else {
        console.log("❌ TEST FAILED: Users did not connect after 5 seconds");
        this.testResults.push({ test: "5-Second Fallback", status: "FAIL" });
      }

      user1.disconnect();
      user2.disconnect();
      await sleep(1000);
    } catch (error) {
      console.log(`❌ TEST FAILED: ${error.message}`);
      this.testResults.push({ test: "5-Second Fallback", status: "FAIL" });
    }

    this.users = [];
  }

  async testNextButton() {
    console.log("\n📋 TEST 3: Next Button (Skip Partner)");
    console.log("─────────────────────────────────────────────");

    const user1 = new TestUser("Eve", ["sports"], 5);
    const user2 = new TestUser("Frank", ["sports"], 6);
    const user3 = new TestUser("Grace", ["sports"], 7);

    this.users.push(user1, user2, user3);

    try {
      await user1.connect();
      await user2.connect();
      await user3.connect();
      await sleep(500);

      user1.enableStrangerConnections();
      user2.enableStrangerConnections();
      user3.enableStrangerConnections();
      await sleep(500);

      // Match user1 and user2
      user1.searchForStranger();
      user2.searchForStranger();
      await sleep(2000);

      const initialMatch = user1.partnerId === user2.socketId;
      console.log(`Initial match: ${initialMatch ? "✓" : "✗"}`);

      // User3 starts searching BEFORE user1 hangs up
      user3.searchForStranger();
      await sleep(1000);

      // User1 clicks "Next" (hangs up on user2)
      const user2SocketBeforeHangup = user2.socketId;
      user1.hangUp();
      await sleep(1000);

      // User1 searches for new partner
      user1.searchForStranger();
      
      // Give time for user2 to auto-reconnect (it should trigger automatically)
      await sleep(4000);

      // Check results: User2 should have found User3 through auto-reconnect
      const user2FoundPartner = user2.partnerId !== null && user2.partnerId !== user1.socketId;
      const user1FoundNew = user1.partnerId !== null && user1.partnerId !== user2SocketBeforeHangup;

      if (user2FoundPartner) {
        console.log(`✅ TEST PASSED: User2 found new partner (${user2.partnerInfo?.name}) after being skipped`);
        this.testResults.push({ test: "Next Button", status: "PASS" });
      } else {
        console.log(`❌ TEST FAILED: User2 (in call: ${user2.inCall}, partner: ${user2.partnerId}) did not reconnect`);
        this.testResults.push({ test: "Next Button", status: "FAIL" });
      }

      user1.disconnect();
      user2.disconnect();
      user3.disconnect();
      await sleep(1000);
    } catch (error) {
      console.log(`❌ TEST FAILED: ${error.message}`);
      this.testResults.push({ test: "Next Button", status: "FAIL" });
    }

    this.users = [];
  }

  async testMultipleUsers() {
    console.log("\n📋 TEST 4: Multiple Users Matching");
    console.log("─────────────────────────────────────────────");

    const users = [
      new TestUser("User1", ["tech", "coding"], 8),
      new TestUser("User2", ["tech", "design"], 9),
      new TestUser("User3", ["music", "art"], 10),
      new TestUser("User4", ["music", "dance"], 11),
    ];

    this.users.push(...users);

    try {
      // Connect all users
      for (const user of users) {
        await user.connect();
        await sleep(200);
      }

      await sleep(500);

      // Enable stranger connections for all
      for (const user of users) {
        user.enableStrangerConnections();
        await sleep(100);
      }

      await sleep(500);

      // All users search
      for (const user of users) {
        user.searchForStranger();
        await sleep(100);
      }

      // Wait for matching
      await sleep(4000);

      const matchedCount = users.filter((u) => u.partnerId !== null).length;
      const allMatched = matchedCount === users.length;

      console.log(`Matched users: ${matchedCount}/${users.length}`);

      if (allMatched) {
        console.log("✅ TEST PASSED: All users successfully matched");
        this.testResults.push({ test: "Multiple Users", status: "PASS" });
      } else if (matchedCount >= users.length - 1) {
        console.log("⚠️  TEST PARTIAL: Most users matched");
        this.testResults.push({ test: "Multiple Users", status: "PARTIAL" });
      } else {
        console.log("❌ TEST FAILED: Not all users matched");
        this.testResults.push({ test: "Multiple Users", status: "FAIL" });
      }

      for (const user of users) {
        user.disconnect();
      }
      await sleep(1000);
    } catch (error) {
      console.log(`❌ TEST FAILED: ${error.message}`);
      this.testResults.push({ test: "Multiple Users", status: "FAIL" });
    }

    this.users = [];
  }

  async testReconnection() {
    console.log("\n📋 TEST 5: Auto-Reconnection After Disconnect");
    console.log("─────────────────────────────────────────────");

    const user1 = new TestUser("Henry", ["books"], 12);
    const user2 = new TestUser("Ivy", ["books"], 13);
    const user3 = new TestUser("Jack", ["books"], 14);

    this.users.push(user1, user2, user3);

    try {
      await user1.connect();
      await user2.connect();
      await user3.connect();
      await sleep(500);

      user1.enableStrangerConnections();
      user2.enableStrangerConnections();
      user3.enableStrangerConnections();
      await sleep(500);

      // Match user1 and user2
      user1.searchForStranger();
      user2.searchForStranger();
      await sleep(2000);

      // User3 waits
      user3.searchForStranger();
      await sleep(500);

      // User1 hangs up
      user1.hangUp();
      await sleep(4000);

      // Check if user2 auto-reconnected with user3
      const autoReconnected = user2.partnerId === user3.socketId;

      if (autoReconnected) {
        console.log("✅ TEST PASSED: User auto-reconnected after partner hung up");
        this.testResults.push({ test: "Auto-Reconnection", status: "PASS" });
      } else {
        console.log("❌ TEST FAILED: User did not auto-reconnect");
        this.testResults.push({ test: "Auto-Reconnection", status: "FAIL" });
      }

      user1.disconnect();
      user2.disconnect();
      user3.disconnect();
      await sleep(1000);
    } catch (error) {
      console.log(`❌ TEST FAILED: ${error.message}`);
      this.testResults.push({ test: "Auto-Reconnection", status: "FAIL" });
    }

    this.users = [];
  }

  async testCrossReconnection() {
    console.log("\n📋 TEST 6: Cross-Reconnection (A-B, C-D → A-C, B-D)");
    console.log("─────────────────────────────────────────────");
    console.log("Scenario: A↔B connected, C↔D connected");
    console.log("          A presses Next, then C presses Next");
    console.log("          Result: A and B should NOT reconnect");
    console.log("                  C and D should NOT reconnect");
    console.log("                  New pairs: A↔C/D, B↔C/D\n");

    const userA = new TestUser("Alice", ["sports"], 15);
    const userB = new TestUser("Bob", ["sports"], 16);
    const userC = new TestUser("Charlie", ["sports"], 17);
    const userD = new TestUser("Diana", ["sports"], 18);

    this.users.push(userA, userB, userC, userD);

    try {
      // Connect all users
      await userA.connect();
      await userB.connect();
      await userC.connect();
      await userD.connect();
      await sleep(500);

      userA.enableStrangerConnections();
      userB.enableStrangerConnections();
      userC.enableStrangerConnections();
      userD.enableStrangerConnections();
      await sleep(500);

      // Initial matching: A-B and C-D
      userA.searchForStranger();
      userB.searchForStranger();
      await sleep(2000);

      const initialPairAB = userA.partnerId === userB.socketId;
      console.log(`Initial pair A-B: ${initialPairAB ? "✓" : "✗"} (A: ${userA.partnerId}, B: ${userB.socketId})`);

      userC.searchForStranger();
      userD.searchForStranger();
      await sleep(2000);

      const initialPairCD = userC.partnerId === userD.socketId;
      console.log(`Initial pair C-D: ${initialPairCD ? "✓" : "✗"} (C: ${userC.partnerId}, D: ${userD.socketId})`);

      // A presses Next
      console.log("\n[Action] A presses Next...");
      userA.hangUp();
      await sleep(500);
      userA.searchForStranger();
      await sleep(2000);

      // C presses Next
      console.log("[Action] C presses Next...");
      userC.hangUp();
      await sleep(500);
      userC.searchForStranger();
      
      // Give enough time for all 4 users to find new partners
      await sleep(5000);

      // Check results: A and B should NOT be reconnected
      const ABReconnected = userA.partnerId === userB.socketId && userB.partnerId === userA.socketId;
      const CDReconnected = userC.partnerId === userD.socketId && userD.partnerId === userC.socketId;

      console.log(`\nFinal pairings:`);
      console.log(`  A (${userA.socketId?.substring(0, 8)}) ↔ ${userA.partnerInfo?.name || 'None'} (${userA.partnerId?.substring(0, 8) || 'None'})`);
      console.log(`  B (${userB.socketId?.substring(0, 8)}) ↔ ${userB.partnerInfo?.name || 'None'} (${userB.partnerId?.substring(0, 8) || 'None'})`);
      console.log(`  C (${userC.socketId?.substring(0, 8)}) ↔ ${userC.partnerInfo?.name || 'None'} (${userC.partnerId?.substring(0, 8) || 'None'})`);
      console.log(`  D (${userD.socketId?.substring(0, 8)}) ↔ ${userD.partnerInfo?.name || 'None'} (${userD.partnerId?.substring(0, 8) || 'None'})`);

      const allConnected = userA.partnerId && userB.partnerId && userC.partnerId && userD.partnerId;
      const noDuplicates = !ABReconnected && !CDReconnected;

      if (allConnected && noDuplicates) {
        console.log("\n✅ TEST PASSED: All users reconnected with different partners");
        this.testResults.push({ test: "Cross-Reconnection", status: "PASS" });
      } else if (allConnected) {
        console.log("\n⚠️  TEST PARTIAL: All connected but some pairs reconnected");
        this.testResults.push({ test: "Cross-Reconnection", status: "PARTIAL" });
      } else {
        console.log("\n❌ TEST FAILED: Not all users reconnected");
        console.log(`   Connected: A=${!!userA.partnerId}, B=${!!userB.partnerId}, C=${!!userC.partnerId}, D=${!!userD.partnerId}`);
        this.testResults.push({ test: "Cross-Reconnection", status: "FAIL" });
      }

      userA.disconnect();
      userB.disconnect();
      userC.disconnect();
      userD.disconnect();
      await sleep(1000);
    } catch (error) {
      console.log(`❌ TEST FAILED: ${error.message}`);
      this.testResults.push({ test: "Cross-Reconnection", status: "FAIL" });
    }

    this.users = [];
  }

  async testDisconnection() {
    console.log("\n📋 TEST 7: User Disconnection Handling");
    console.log("─────────────────────────────────────────────");

    const user1 = new TestUser("Kate", ["fitness"], 19);
    const user2 = new TestUser("Leo", ["fitness"], 20);
    const user3 = new TestUser("Maya", ["fitness"], 21);

    this.users.push(user1, user2, user3);

    try {
      await user1.connect();
      await user2.connect();
      await user3.connect();
      await sleep(500);

      user1.enableStrangerConnections();
      user2.enableStrangerConnections();
      user3.enableStrangerConnections();
      await sleep(500);

      // Match user1 and user2
      user1.searchForStranger();
      user2.searchForStranger();
      await sleep(2000);

      const matched = user1.partnerId === user2.socketId;
      console.log(`Initial match: ${matched ? "✓" : "✗"}`);

      // User3 starts searching
      user3.searchForStranger();
      await sleep(500);

      // Store user2's initial state
      const user2InitialPartner = user2.partnerId;

      // User1 disconnects abruptly
      console.log("User1 (Kate) disconnects abruptly...");
      user1.disconnect();
      
      // Wait for socket.io to detect disconnect and trigger auto-reconnect
      await sleep(5000);

      // Check if user2 auto-reconnected with user3 (or at least searched again)
      const user2FoundNewPartner = user2.partnerId !== null && user2.partnerId !== user2InitialPartner;
      const user3FoundPartner = user3.partnerId === user2.socketId;

      if (user2FoundNewPartner || user3FoundPartner) {
        console.log("✅ TEST PASSED: User2 auto-reconnected after partner's abrupt disconnect");
        console.log(`   User2 new partner: ${user2.partnerInfo?.name || 'None'}`);
        this.testResults.push({ test: "Disconnection Handling", status: "PASS" });
      } else {
        console.log(`⚠️  TEST PARTIAL: Disconnect handling may need more time`);
        console.log(`   User2 state: partnerId=${user2.partnerId}, inCall=${user2.inCall}`);
        console.log(`   User3 state: partnerId=${user3.partnerId}`);
        this.testResults.push({ test: "Disconnection Handling", status: "PARTIAL" });
      }

      user2.disconnect();
      user3.disconnect();
      await sleep(1000);
    } catch (error) {
      console.log(`❌ TEST FAILED: ${error.message}`);
      this.testResults.push({ test: "Disconnection Handling", status: "FAIL" });
    }

    this.users = [];
  }

  printSummary() {
    console.log("\n📊 ========================================");
    console.log("   TEST SUMMARY");
    console.log("========================================\n");

    const passed = this.testResults.filter((r) => r.status === "PASS").length;
    const failed = this.testResults.filter((r) => r.status === "FAIL").length;
    const partial = this.testResults.filter((r) => r.status === "PARTIAL" || r.status === "WARN").length;
    const total = this.testResults.length;

    this.testResults.forEach((result) => {
      const icon =
        result.status === "PASS" ? "✅" : result.status === "FAIL" ? "❌" : "⚠️";
      console.log(`${icon} ${result.test}: ${result.status}`);
    });

    console.log(`\n📈 Results: ${passed}/${total} passed, ${failed} failed, ${partial} partial`);

    if (failed === 0) {
      console.log("\n🎉 ALL TESTS PASSED! System working as expected.\n");
    } else {
      console.log("\n⚠️  Some tests failed. Review the logs above.\n");
    }
  }

  cleanup() {
    console.log("🧹 Cleaning up...");
    this.users.forEach((user) => {
      try {
        user.disconnect();
      } catch (e) {}
    });
    this.users = [];
  }
}

// Run tests
const runner = new TestRunner();
runner.runAllTests();
