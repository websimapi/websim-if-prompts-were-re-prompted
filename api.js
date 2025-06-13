async function getUserInterests(currentUser) {
    if (!currentUser) return 'The user is anonymous. Generate prompts based on generally popular, trending, and visually spectacular creative themes.';

    let interests = [];

    // 1. User's own projects
    try {
        const userProjectsResponse = await fetch(`/api/v1/users/${currentUser.username}/projects?first=30&posted=true&sort_by=updated_at`);
        if (userProjectsResponse.ok) {
            const userProjects = await userProjectsResponse.json();
            userProjects.projects.data.forEach(p => {
                if (p.project.title) interests.push(p.project.title);
                if (p.site && p.site.prompt && p.site.prompt.text) {
                    interests.push(p.site.prompt.text);
                }
            });
        }
    } catch (e) {
        console.error("Couldn't fetch user projects:", e);
    }

    // 2. Projects from followed users
    try {
        const followingResponse = await fetch(`/api/v1/users/${currentUser.username}/following?first=15`);
        if (followingResponse.ok) {
            const followingData = await followingResponse.json();
            const followedUsers = followingData.following.data.map(f => f.follow.user);

            for (const followedUser of followedUsers) {
                if (followedUser && followedUser.username) {
                    const followedProjectsResponse = await fetch(`/api/v1/users/${followedUser.username}/projects?first=5&posted=true&sort_by=updated_at`);
                    if (followedProjectsResponse.ok) {
                        const followedProjects = await followedProjectsResponse.json();
                        followedProjects.projects.data.forEach(p => {
                            if (p.project.title) interests.push(p.project.title);
                            if (p.site && p.site.prompt && p.site.prompt.text) {
                                interests.push(p.site.prompt.text);
                            }
                        });
                    }
                }
            }
        }
    } catch (e) {
        console.error("Couldn't fetch followed users' projects:", e);
    }

    // 3. User's liked projects
    try {
        const likedResponse = await fetch(`/api/v1/users/${currentUser.username}/likes?first=30`);
        if (likedResponse.ok) {
            const likedData = await likedResponse.json();
            likedData.likes.data.forEach(l => {
                if (l.project && l.project.title) interests.push(l.project.title);
                if (l.site && l.site.prompt && l.site.prompt.text) {
                    interests.push(l.site.prompt.text);
                }
            });
        }
    } catch(e) {
        console.error("Couldn't fetch user likes:", e);
    }

    if (interests.length > 0) {
        try {
            const uniqueInterests = [...new Set(interests)].join(', ');
            const completion = await websim.chat.completions.create({
                messages: [{
                    role: 'system',
                    content: 'You are an assistant that summarizes a list of topics and prompts into a concise list of key themes and interests. Extract the core concepts. Respond with a comma-separated list of no more than 10-15 key themes.'
                }, {
                    role: 'user',
                    content: `Here is a list of project titles and prompts from a user and people they follow: ${uniqueInterests}`
                }],
            });
            return `The user has shown interest in the following topics: ${completion.content}.`;
        } catch(e) {
            console.error("Error summarizing interests, using raw data:", e);
            return `The user has shown interest in: ${[...new Set(interests)].slice(0, 20).join(', ')}.`;
        }
    }

    return `The user's username is '${currentUser.username}' and their description is '${currentUser.description}'. They haven't created, liked, or followed anyone with public projects yet, so generate prompts based on generally popular and trending creative themes.`;
}

export async function fetchNewPrompts(currentUser, count) {
    console.log('Fetching new personalized prompts for web apps...');
    try {
        const userInterestSummary = await getUserInterests(currentUser);
        
        const completion = await websim.chat.completions.create({
            messages: [{
                role: 'system',
                content: `You are a creative idea generator for interactive web apps. Your goal is to create a personalized, engaging, and endless vertical social media feed for a user.
                ${userInterestSummary}
                Based on this, generate ${count} unique and diverse ideas for small, interactive web experiences or digital toys.
                The ideas should be imaginative, ranging from simple physics simulations, to generative art, mini-games, or interactive stories, while being tailored to the user's inferred interests. Also, introduce some related but new concepts to keep the feed fresh.
                The output should be a prompt that can be given to another AI to build the web app. For example: "A simple gravity simulator where you can click to add planets" or "A generative art piece that creates flowers based on mouse movement".
                Respond with a JSON object following this schema: { "prompts": ["idea1", "idea2", ...] }`,
            }, {
                role: 'user',
                content: `Generate ${count} prompts.`,
            }],
            json: true,
        });

        const result = JSON.parse(completion.content);
        if (result.prompts && Array.isArray(result.prompts)) {
            console.log(`Fetched ${result.prompts.length} new personalized prompts.`);
            return result.prompts;
        }
        return [];
    } catch (error) {
        console.error('Error fetching prompts:', error);
        // Add some fallback prompts
        return [
            "A simple particle system that follows the mouse",
            "A mini-game where you have to click a bouncing ball",
            "A generative art piece that creates a unique tree on each load",
            "An interactive story with two choices that lead to different endings",
            "A relaxing soundboard with different nature sounds",
            "A CSS-only animation of a solar system",
            "A text adventure game where you explore a cave"
        ];
    }
}

export async function fetchFollowingProjects(currentUser, count, afterCursor = null) {
    if (!currentUser) return { projects: [], meta: null };
    try {
        console.log(`Fetching projects from users followed by @${currentUser.username}...`);
        const url = `/api/v1/users/${currentUser.username}/following/projects?first=${count}&posted=true&sort_by=updated_at${afterCursor ? `&after=${afterCursor}` : ''}`;
        const response = await fetch(url);
        if (!response.ok) {
            console.error(`Failed to fetch following projects: ${response.status} ${response.statusText}`);
            return { projects: [], meta: null };
        }
        const data = await response.json();
        if (data.projects && data.projects.data) {
            console.log(`Fetched ${data.projects.data.length} projects from followed users.`);
            return { projects: data.projects.data, meta: data.projects.meta };
        }
        return { projects: [], meta: null };
    } catch (error) {
        console.error('Error fetching following projects:', error);
        return { projects: [], meta: null };
    }
}

export async function generateWebApp(prompt, existingHtml = null) {
    try {
        console.log(`Generating web app for prompt: "${prompt}"`);
        
        const aiKeywords = ['ai', 'llm', 'language model'];
        const ttsKeywords = ['tts', 'text to speech'];
        const multiplayerKeywords = ['multiplayer', 'realtime'];
        
        const promptContainsAIKeywords = aiKeywords.some(keyword => prompt.toLowerCase().includes(keyword));
        const promptContainsTTSKeywords = ttsKeywords.some(keyword => prompt.toLowerCase().includes(keyword));
        const promptContainsMultiplayerKeywords = multiplayerKeywords.some(keyword => prompt.toLowerCase().includes(keyword));

        const multiplayerScriptInstructions = `
You have access to a multiplayer API via the global \`WebsimSocket\` object. Here's a guide to its functionality:

**Core Concepts:**
- \`room.roomState\`: A shared object for all players, ideal for world state (e.g., item positions).
- \`room.presence\`: Per-player state (e.g., cursor position, health). Each client owns its presence.
- \`room.peers\`: An object containing info about all connected players (username, avatarUrl).

**Getting Started:**
\`\`\`javascript
const room = new WebsimSocket();
await room.initialize();

// Your client ID
console.log('My client ID:', room.clientId);

// Your own info
console.log('My info:', room.peers[room.clientId]);
\`\`\`

**Synchronizing State:**
1.  **Your State (Presence):**
    -   To broadcast your state: \`room.updatePresence({ x: 100, y: 100, status: 'ready' });\`
    -   To listen for changes from anyone:
        \`\`\`javascript
        room.subscribePresence((allPlayersPresence) => {
            // Re-render all players based on the new presence data
            // For example, to get your own updated presence:
            const myPresence = allPlayersPresence[room.clientId];
        });
        \`\`\`

2.  **Shared State (Room State):**
    -   To update shared state (only what you provide is merged): \`room.updateRoomState({ worldObjects: { 'rock-1': { x: 50, y: 50 } } });\`
    -   To delete an item, set its key to \`null\`: \`room.updateRoomState({ worldObjects: { 'rock-1': null } });\`
    -   To listen for shared state changes:
        \`\`\`javascript
        room.subscribeRoomState((currentRoomState) => {
            // Re-render the world based on the new room state
        });
        \`\`\`

3.  **Affecting Other Players (Requesting Updates):**
    You can't directly change another player's state. You must request they change it.
    -   **Sender:** \`room.requestPresenceUpdate('other-client-id', { type: 'TAKE_DAMAGE', amount: 10 });\`
    -   **Receiver:**
        \`\`\`javascript
        room.subscribePresenceUpdateRequests((updateRequest, fromClientId) => {
            if (updateRequest.type === 'TAKE_DAMAGE') {
                const myCurrentPresence = room.presence[room.clientId];
                room.updatePresence({ health: myCurrentPresence.health - updateRequest.amount });
            }
        });
        \`\`\`

**Ephemeral Events (e.g., Sound Effects):**
Use for things that don't need to be synchronized state.
-   **Sending:** \`room.send({ type: 'explosion', x: 100, y: 100 });\`
-   **Receiving:**
    \`\`\`javascript
    room.onmessage = (event) => {
        const { data, clientId } = event; // data is what you sent, clientId is the sender
        if (data.type === 'explosion') {
            // create an explosion effect at data.x, data.y
        }
    };
    \`\`\`

Remember to make your multiplayer experience simple and clear. Often, just sharing cursor positions via \`room.updatePresence\` is a great start.
`;
        let systemInstructions;
        if (existingHtml) {
            systemInstructions = `You are an expert web developer specializing in modifying existing single-file, interactive web experiences.
The user wants to change an existing web app.
Here is the complete current HTML for the app:
\`\`\`html
${existingHtml}
\`\`\`

Your task is to modify this HTML based on the user's request.
The user's request is: "${prompt}".

Generate a complete, self-contained HTML document with the modifications.
The HTML should include all necessary CSS within a <style> tag and all JavaScript within a <script> tag.
Do NOT include <html>, <head>, or <body> tags. The code you generate will be placed inside the body of an iframe.
Ensure the CSS makes the content fill the available space and is visually appealing. Use modern CSS like flexbox or grid.
The JavaScript should make the experience interactive and engaging.
Keep the code concise and creative. Do not use external libraries or assets.
Your response should be the FULL new HTML content, not just the changes.`;
        } else {
            systemInstructions = `You are an expert web developer specializing in creating single-file, interactive web experiences.
Generate a complete, self-contained HTML document based on the user's prompt.
The HTML should include all necessary CSS within a <style> tag and all JavaScript within a <script> tag.
Do NOT include <html>, <head>, or <body> tags. The code you generate will be placed inside the body of an iframe.
Ensure the CSS makes the content fill the available space and is visually appealing. Use modern CSS like flexbox or grid.
The JavaScript should make the experience interactive and engaging.
Keep the code concise and creative. Do not use external libraries or assets.`;
        }

        const unifiedScriptInstructions = `
Your script can communicate with the parent window to request services like image generation, language model completions, or text-to-speech. Below is a template for a robust message handler.

\`\`\`javascript
// --- Start of script template ---

// Use Maps to track callbacks for async requests
const llmCallbacks = new Map();
const ttsCallbacks = new Map();

// Unified message handler
window.addEventListener('message', (event) => {
  const { type, requestId, response, error, imageId, imageUrl, audioUrl } = event.data || {};

  // Handler for LLM responses
  if ((type === 'llm-response' || type === 'llm-error') && requestId && llmCallbacks.has(requestId)) {
    const callback = llmCallbacks.get(requestId);
    if (type === 'llm-response') {
      callback(null, response); // Node.js-style callback: (error, data)
    } else {
      callback(error, null);
    }
    llmCallbacks.delete(requestId); // Clean up
    return;
  }
  
  // Handler for TTS responses
  if ((type === 'tts-generated' || type === 'tts-error') && requestId && ttsCallbacks.has(requestId)) {
    const callback = ttsCallbacks.get(requestId);
    if (type === 'tts-generated') {
      callback(null, audioUrl);
    } else {
      callback(error, null);
    }
    ttsCallbacks.delete(requestId);
    return;
  }

  // Handler for generated images
  if (type === 'image-generated' && imageId) {
    const imgElement = document.getElementById(imageId);
    if (imgElement) {
      imgElement.src = imageUrl;
    }
    return;
  }
});

/**
 * Handles errors for <img> tags. Call this with onerror="handleImageError(this)".
 * This function requests a new image from the parent window using the image's alt text as a prompt.
 */
function handleImageError(img) {
  // Prevent infinite loops if the generated image also fails
  if (img.dataset.retried) return;
  img.dataset.retried = 'true';

  window.parent.postMessage({
    type: 'request-image',
    prompt: img.alt || 'A random beautiful image',
    imageId: img.id
  }, '*');
}

/**
 * Calls a language model with a conversation history.
 * @param {Array<Object>} messages - An array of message objects (e.g., [{ role: 'user', content: 'Hi' }]).
 * @param {Function} callback - A function to call with the result, in the form (error, responseText).
 */
function callLlm(messages, callback) {
  const requestId = 'llm-' + Date.now() + '-' + Math.random();
  llmCallbacks.set(requestId, callback);
  window.parent.postMessage({
    type: 'request-llm',
    payload: { messages },
    requestId: requestId,
  }, '*');
}

/**
 * Requests text-to-speech synthesis for a given string.
 * @param {string} text - The text to be synthesized.
 * @param {Function} callback - A function to call with the result, in the form (error, audioUrl).
 */
function requestTts(text, callback) {
    const requestId = 'tts-' + Date.now() + '-' + Math.random();
    ttsCallbacks.set(requestId, callback);
    window.parent.postMessage({
        type: 'request-tts',
        text: text,
        requestId: requestId,
    }, '*');
}

// --- End of script template ---
// ... Your application-specific code goes here ...
\`\`\`
`;
        
        if (promptContainsMultiplayerKeywords) {
            systemInstructions += `
This prompt involves multiplayer/realtime features. ${multiplayerScriptInstructions}`;
        }
        
        if (promptContainsAIKeywords) {
            systemInstructions += `
This prompt involves AI. You have access to a language model. Please use the \`callLlm\` helper function from the template below to build your application.`;
        }
        
        if (promptContainsTTSKeywords) {
            systemInstructions += `
This prompt involves Text-to-Speech. You have access to a TTS service. Please use the \`requestTts\` helper function from the template below to build your application.`;
        }

        systemInstructions += `
IMPORTANT: If you use <img> tags, always include an \`id\` attribute and use the \`onerror="handleImageError(this)"\` attribute to handle broken images. The script template below includes the necessary helper function.`;
        
        systemInstructions += unifiedScriptInstructions;

        systemInstructions += `
Example of an image tag: <img src="some-url.jpg" alt="A beautiful sunset" id="image-1" onerror="handleImageError(this)">

Example of using the LLM:
\`\`\`javascript
const conversation = [{ role: 'system', content: 'You are a cat.' }];
function talkToCat(whatToSay) {
    conversation.push({ role: 'user', content: whatToSay });
    callLlm(conversation, (err, response) => {
        if (err) { console.error(err); return; }
        conversation.push({ role: 'assistant', content: response });
        // update UI with 'response'
    });
}
\`\`\`

Example of using TTS:
\`\`\`javascript
requestTts('Hello world!', (err, audioUrl) => {
    if (err) { console.error(err); return; }
    const audio = new Audio(audioUrl);
    audio.play();
});
\`\`\`

Respond ONLY with a JSON object following this schema: { "html": "<your single file html content>" }`;

        const completion = await websim.chat.completions.create({
            messages: [{
                role: 'system',
                content: systemInstructions,
            }, {
                role: 'user',
                content: prompt,
            }],
            json: true,
        });

        const result = JSON.parse(completion.content);
        if (result.html) {
            return result.html;
        }
        return '<div>Error: AI did not return valid HTML content.</div>';
    } catch (error) {
        console.error('Error generating web app:', error);
        return `<div style="padding: 2em; color: red; font-family: sans-serif;">
                    <h2>Error Generating Web App</h2>
                    <p>Prompt: ${prompt}</p>
                    <p>${error.message}</p>
                </div>`;
    }
}