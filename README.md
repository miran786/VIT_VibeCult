# VIT VibeCult

Real-time video chat application with intelligent keyword-based user matching.

## Running the Project

### Installation

```bash
npm install
```

### Start Server

```bash
npm start
```

The application will be available at `http://localhost:3000`

## Running Tests

Make sure to be in the test directory to run these commands.
Ensure the server is running before executing tests.

Run the below commands in .\test> directory

```bash
# Terminal 1: Start server
npm start

# Terminal 2: Run tests
npm test
```

## Test Cases

The test suite includes 7 automated tests:

### Test 1: Keyword Matching

Verifies that users with overlapping keywords connect instantly (under 2 seconds).

### Test 2: 5-Second Fallback Matching

Confirms that users with different keywords are matched after a 5-second timeout threshold.

### Test 3: Next Button Functionality

Tests that when a user skips their current partner, the skipped user automatically reconnects with another available user.

### Test 4: Multiple Concurrent Users

Validates that the system correctly handles and matches multiple users simultaneously.

### Test 5: Auto-Reconnection

Ensures that when a user's partner disconnects, they automatically search for and connect with a new partner.

### Test 6: Cross-Reconnection Prevention

Tests that users who recently disconnected (A-B, C-D pairs) do not immediately reconnect with their previous partners. Ensures variety in matching.

### Test 7: Disconnection Handling

Verifies proper cleanup and reconnection behavior when a user abruptly disconnects from the system.

## Features

### Core Functionality

- Real-time video and audio communication using WebRTC
- Text chat during video calls
- Screen sharing capability
- Call recording (start, pause, resume, stop)

### Matching System

- Keyword-based matching: Users with similar interests connect instantly
- Fallback matching: Users connect randomly after 5 seconds if no keyword match is found
- Recent connection prevention: Users cannot reconnect with the same partner within a 5-second window
- Queue-based system with automatic matching every second

### User Experience

- Landing page with user information collection (name and interests)
- Automatic reconnection when partner disconnects
- Next/Skip button to find new partners
- Camera and microphone toggle controls
- Theme toggle (light/dark mode)
- Display of partner information (name and interests)

### Technical Features

- Socket.IO for real-time communication
- WebRTC peer-to-peer connections
- Automatic ICE candidate handling
- Connection state management
- Configurable waiting queue system
- Server-side user data tracking and matching

## Architecture

### Server (app.js)

- Express HTTP server with Socket.IO integration
- User matching algorithm with keyword prioritization
- Queue management for waiting users
- Recent connection tracking to prevent immediate re-matching
- Background matching loop runs every 1 second

### Client (public/)

- Modular JavaScript architecture
- Separate handlers for WebRTC, UI, and WebSocket communication
- State management for call states and user information
- Responsive design with CSS theming support

## Configuration

Default port: 3000 (configurable via `PORT` environment variable)

## Dependencies

- express: ^4.17.1
- socket.io: ^4.1.1
- nodemon: ^2.0.22 (development)

## Test Dependencies

- socket.io-client: ^4.1.1
