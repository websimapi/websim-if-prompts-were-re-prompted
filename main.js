import { fetchNewPrompts, generateWebApp, fetchFollowingProjects } from './api.js';
import { createFeedItemElement, updateFeedItem, hideLoading, showLoading, showFinalError } from './ui.js';
import { getLikedItems, isLiked, addLike, removeLike } from './liked.js';

const feedContainer = document.getElementById('feed-container');
const likedFeedContainer = document.getElementById('liked-feed-container');
const lockButton = document.getElementById('lock-button');
const likeButton = document.getElementById('like-button');
const controlsContainer = document.getElementById('top-right-controls');
const toggleControlsButton = document.getElementById('toggle-controls-button');

const MIN_AHEAD_BUFFER = 7;
const BATCH_SIZE = 10;

let isFetching = false;
let itemsQueue = [];
let user = null;
let followingCursor = null; // for pagination
let hasMoreFollowedProjects = true; // to know if we should keep fetching
let processedProjectIds = new Set(); // for preventing duplicates
let isScrollLocked = false;
let currentFeedMode = 'main'; // 'main' or 'liked'
let mainFeedScrollTop = 0;
let likedFeedBuilt = false;

async function regenerateItem(itemElement, originalPrompt, project, author) {
    const userInput = window.prompt("Modify the prompt to regenerate this item, or leave blank for a new variation:", originalPrompt);

    if (userInput === null) {
        console.log('Regeneration cancelled by user.');
        return;
    }

    let newPrompt;
    if (userInput.trim() === "" || userInput.trim() === originalPrompt) {
        newPrompt = `${originalPrompt} (seed: ${Date.now()})`;
    } else {
        newPrompt = userInput.trim();
    }
    
    console.log(`Regenerating item with prompt: "${newPrompt}"`);
    
    // Show a loading state on the specific item
    const promptInfo = itemElement.querySelector('.prompt-info');
    if (promptInfo) {
        promptInfo.textContent = 'Regenerating...';
    }
    const iframe = itemElement.querySelector('.sandbox-frame');
    const existingHtml = iframe ? iframe.srcdoc : null; // Extract current code

    if (iframe) {
        iframe.srcdoc = '<div style="display:flex;justify-content:center;align-items:center;height:100%;font-family:sans-serif;color:#888;"><h2>Regenerating...</h2></div>';
    }

    const feedItemContainer = itemElement.parentElement;
    const oldItemId = feedItemContainer.dataset.itemId;

    // Call generateWebApp and update
    const htmlContent = await generateWebApp(newPrompt, existingHtml);
    updateFeedItem(itemElement, newPrompt, htmlContent, project, author);

    if (isLiked(oldItemId)) {
        removeLike(oldItemId);
        likedFeedBuilt = false; // Mark liked feed as dirty so it can be rebuilt
        console.log(`Unliked old item after regeneration: ${oldItemId}`);
        updateLikeButtonState();
    }
}

function setupControlsToggle() {
    if (!toggleControlsButton || !controlsContainer) return;

    toggleControlsButton.addEventListener('click', () => {
        const isCollapsed = controlsContainer.classList.toggle('collapsed');
        document.body.classList.toggle('controls-hidden', isCollapsed);
        if (isCollapsed) {
            toggleControlsButton.textContent = '▶';
            toggleControlsButton.title = 'Show controls';
        } else {
            toggleControlsButton.textContent = '◀';
            toggleControlsButton.title = 'Hide controls';
        }
    });
}

function setupLockButton() {
    if (!lockButton) return;

    lockButton.addEventListener('click', () => {
        isScrollLocked = !isScrollLocked;
        const activeContainer = currentFeedMode === 'main' ? feedContainer : likedFeedContainer;

        if (isScrollLocked) {
            lockButton.textContent = '🔐';
            lockButton.classList.add('locked');
            activeContainer.style.overflowY = 'hidden';
        } else {
            lockButton.textContent = '🔒';
            lockButton.classList.remove('locked');
            activeContainer.style.overflowY = 'scroll';
        }
    });
}

function getCurrentFeedItem() {
    const activeContainer = currentFeedMode === 'main' ? feedContainer : likedFeedContainer;
    const currentItemIndex = Math.round(activeContainer.scrollTop / window.innerHeight);
    return activeContainer.children[currentItemIndex];
}

function updateLikeButtonState() {
    if (!likeButton) return;

    if (currentFeedMode === 'liked') {
        likeButton.textContent = '📚';
        likeButton.classList.add('liked-feed-active');
        likeButton.classList.remove('liked');
        likeButton.title = "Right-click to return to main feed";
        return;
    }

    likeButton.classList.remove('liked-feed-active');
    likeButton.title = "Like (Left-click) / Toggle Liked Feed (Right-click)";

    const currentItem = getCurrentFeedItem();
    if (!currentItem) {
        likeButton.textContent = '♡';
        likeButton.classList.remove('liked');
        return;
    }

    const itemId = currentItem.dataset.itemId;
    if (isLiked(itemId)) {
        likeButton.textContent = '❤️';
        likeButton.classList.add('liked');
    } else {
        likeButton.textContent = '♡';
        likeButton.classList.remove('liked');
    }
}

function handleLikeClick() {
    if (currentFeedMode === 'liked') return; // Can't like/unlike in liked feed
    likedFeedBuilt = false; // Mark liked feed as dirty so it rebuilds

    const currentItem = getCurrentFeedItem();
    if (!currentItem || !currentItem.dataset.likeData) return;

    const itemId = currentItem.dataset.itemId;
    const itemData = JSON.parse(currentItem.dataset.likeData);

    if (isLiked(itemId)) {
        removeLike(itemId);
    } else {
        addLike(itemData);
    }
    updateLikeButtonState();
}

async function handleFeedToggle(e) {
    e.preventDefault();
    if (isFetching) return;

    if (currentFeedMode === 'main') {
        await showLikedFeed();
    } else {
        await showMainFeed();
    }
}

async function showLikedFeed() {
    currentFeedMode = 'liked';
    console.log('Switching to liked feed.');
    isFetching = true; // Prevent main feed logic during switch
    feedContainer.removeEventListener('scroll', handleScroll);

    // Save main feed scroll position
    mainFeedScrollTop = feedContainer.scrollTop;

    if (!likedFeedBuilt) {
        showLoading('Loading your liked items...');
        likedFeedContainer.innerHTML = ''; // Clear previous just in case

        const likedItems = getLikedItems().reverse(); // Show most recent likes first
        if (likedItems.length === 0) {
            const emptyState = document.createElement('div');
            emptyState.className = 'feed-item';
            emptyState.innerHTML = `<div class="feed-item-content" style="justify-content: center; align-items: center; text-align: center; padding: 20px; font-family: sans-serif;">
                <h2>No Liked Items Yet</h2>
                <p>In the main feed, left-click the heart icon (♡) to save an item here.</p>
                <p>Right-click the book icon (📚) to return to the main feed.</p>
            </div>`;
            likedFeedContainer.appendChild(emptyState);
        } else {
            for (const likedItem of likedItems) {
                const { prompt, htmlContent, project, author } = likedItem;
                const itemElement = createFeedItemElement(author, project, likedFeedContainer);
                
                const regenerateButton = itemElement.querySelector('.regenerate-button');
                if (regenerateButton) {
                    regenerateButton.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        regenerateItem(itemElement, prompt, project, author);
                    });
                }
                
                updateFeedItem(itemElement, prompt, htmlContent, project, author);
            }
        }
        likedFeedBuilt = true;
        hideLoading();
    }
    
    feedContainer.style.display = 'none';
    likedFeedContainer.style.display = 'block';

    // Handle scroll lock state
    feedContainer.style.overflowY = 'scroll'; // always unlock hidden container
    likedFeedContainer.style.overflowY = isScrollLocked ? 'hidden' : 'scroll';
    
    likedFeedContainer.scrollTop = 0; // Scroll to top
    updateLikeButtonState();
    isFetching = false; // Allow toggling back
}

async function showMainFeed() {
    currentFeedMode = 'main';
    console.log('Switching to main feed.');
    
    showLoading('Returning to main feed...');

    // Toggle visibility
    likedFeedContainer.style.display = 'none';
    feedContainer.style.display = 'block';

    // Handle scroll lock state
    likedFeedContainer.style.overflowY = 'scroll'; // always unlock hidden container
    feedContainer.style.overflowY = isScrollLocked ? 'hidden' : 'scroll';
    
    // Restore scroll position
    feedContainer.scrollTop = mainFeedScrollTop;
    
    hideLoading();
    feedContainer.addEventListener('scroll', handleScroll, { passive: true });
    updateLikeButtonState();
    
    // Allow fetching again for the main feed
    isFetching = false;
}

function setupLikeButton() {
    if (!likeButton) return;
    likeButton.addEventListener('click', handleLikeClick);
    likeButton.addEventListener('contextmenu', handleFeedToggle);
}

async function fetchAndQueueItems() {
    if (isFetching) return;
    isFetching = true;
    console.log('Fetching new items...');

    try {
        const promises = [];
        // Always fetch new prompts from AI
        promises.push(fetchNewPrompts(user, BATCH_SIZE));
        
        // Only fetch followed projects if user is logged in AND we believe there are more to fetch
        if (user && hasMoreFollowedProjects) {
            promises.push(fetchFollowingProjects(user, BATCH_SIZE, followingCursor));
        }

        const results = await Promise.all(promises);
        const prompts = results[0] || [];
        
        const followedResult = (user && hasMoreFollowedProjects) ? results[1] : null;
        let followedProjects = [];

        if (followedResult) {
            followedProjects = followedResult.projects || [];
            if (followedResult.meta) {
                followingCursor = followedResult.meta.end_cursor;
                hasMoreFollowedProjects = followedResult.meta.has_next_page;
            } else {
                hasMoreFollowedProjects = false;
            }
        }
        
        const newItems = [];
        newItems.push(...prompts.map(p => ({ type: 'generated', data: p })));
        
        // Filter out duplicates and invalid projects
        const newFollowedProjects = followedProjects.filter(p => {
            const isValid = p.project && p.site && p.site.prompt && p.site.prompt.text;
            if (!isValid) return false;
            if (processedProjectIds.has(p.project.id)) {
                console.log(`Skipping duplicate project: ${p.project.title || p.project.id}`);
                return false;
            }
            return true;
        });

        // Add new project IDs to the set
        newFollowedProjects.forEach(p => processedProjectIds.add(p.project.id));
        
        newItems.push(...newFollowedProjects.map(p => ({ type: 'project', data: p })));

        if (newItems.length === 0) {
            console.log("No new items fetched.");
             if (user && !hasMoreFollowedProjects) {
                console.log("No more projects from followed users.");
            }
            return;
        }
        
        // Shuffle the newly fetched items together
        for (let i = newItems.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [newItems[i], newItems[j]] = [newItems[j], newItems[i]];
        }

        itemsQueue.push(...newItems);
        console.log(`Added ${newItems.length} new items. Queue size: ${itemsQueue.length}`);

    } catch (e) {
        console.error('Error fetching more items:', e);
    } finally {
        isFetching = false;
    }
}

async function createAndAppendItem() {
    if (itemsQueue.length === 0) {
        await fetchAndQueueItems();
        if (itemsQueue.length === 0) {
            console.log("Queue is still empty. Cannot create item.");
            return;
        }
    }
    const item = itemsQueue.shift();
    if (!item) return;

    if (item.type === 'generated') {
        const prompt = item.data;
        const itemElement = createFeedItemElement(user, null, feedContainer);
        
        const regenerateButton = itemElement.querySelector('.regenerate-button');
        if (regenerateButton) {
            regenerateButton.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                regenerateItem(itemElement, prompt, null, user);
            });
        }
        
        const htmlContent = await generateWebApp(prompt);
        updateFeedItem(itemElement, prompt, htmlContent, null, user);
    } else if (item.type === 'project') {
        const projectData = item.data;
        const author = projectData.project.created_by;
        const project = projectData.project;
        
        const itemElement = createFeedItemElement(author, project, feedContainer);
        
        const prompt = projectData.site.prompt.text;

        const regenerateButton = itemElement.querySelector('.regenerate-button');
        if (regenerateButton) {
            regenerateButton.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                regenerateItem(itemElement, prompt, project, author);
            });
        }

        const htmlContent = await generateWebApp(prompt);
        
        updateFeedItem(itemElement, prompt, htmlContent, project, author);
    }
}

async function handleScroll() {
    updateLikeButtonState();
    if (isFetching || isScrollLocked || currentFeedMode !== 'main') return;

    const totalItems = feedContainer.children.length;
    const currentItemIndex = Math.round(feedContainer.scrollTop / window.innerHeight);
    const remainingItems = totalItems - currentItemIndex - 1;

    if (remainingItems < MIN_AHEAD_BUFFER) {
        const itemsToCreate = MIN_AHEAD_BUFFER - remainingItems;
        console.log(`Buffer low (${remainingItems} remaining), creating ${itemsToCreate} new items.`);
        
        const creationPromises = [];
        for (let i = 0; i < itemsToCreate; i++) {
            creationPromises.push(createAndAppendItem());
        }
        await Promise.all(creationPromises);
    }
}

async function main() {
    setupControlsToggle();
    setupLockButton();
    setupLikeButton();
    try {
        user = await websim.getUser();
        if (user) {
            showLoading(`Building your personalized feed, @${user.username}...`);
        } else {
            showLoading('Building your feed...');
        }
    } catch (e) {
        console.log("Could not get user, continuing as anonymous.");
        showLoading('Building your feed...');
    }
    
    await fetchAndQueueItems();

    if (itemsQueue.length === 0) {
        showFinalError('Could not generate feed. Please try again later.');
        return;
    }
    
    const initialItemsCount = Math.min(MIN_AHEAD_BUFFER, itemsQueue.length);
    const initialPromises = [];
    for (let i = 0; i < initialItemsCount; i++) {
        initialPromises.push(createAndAppendItem());
    }
    await Promise.all(initialPromises);
    
    hideLoading();
    updateLikeButtonState();

    feedContainer.addEventListener('scroll', handleScroll, { passive: true });
}

main();

window.addEventListener('message', async (event) => {
    // We can't reliably check origin for srcdoc iframes, so we proceed with caution,
    // but the check for message type provides some security.
    if (!event.data || !event.data.type) return;

    const { type, payload, requestId, prompt, imageId, text } = event.data;
    const sourceIframeWindow = event.source;

    switch (type) {
        case 'request-image':
            if (!imageId) {
                console.error('Received image request without an imageId.');
                return;
            }

            console.log(`Received request to generate image for prompt: "${prompt}" (imageId: ${imageId})`);

            try {
                const aspectRatio = window.innerWidth > window.innerHeight ? "16:9" : "9:16";
                const result = await websim.imageGen({
                    prompt: prompt || 'a stunning, high-quality, vibrant image',
                    aspect_ratio: aspectRatio,
                });

                console.log(`Generated new image: ${result.url}`);

                sourceIframeWindow.postMessage({
                    type: 'image-generated',
                    imageUrl: result.url,
                    imageId: imageId
                }, '*');

            } catch (e) {
                console.error('Failed to generate replacement image:', e);
            }
            break;

        case 'request-llm':
            if (!payload || !payload.messages || !requestId) {
                console.error('Received invalid LLM request.', event.data);
                return;
            }
    
            console.log(`Received LLM request with requestId: ${requestId}`);
    
            try {
                // Ensure payload is safe, e.g. only contains `messages`
                const completion = await websim.chat.completions.create({
                    messages: payload.messages,
                });
                
                sourceIframeWindow.postMessage({
                    type: 'llm-response',
                    response: completion.content,
                    requestId: requestId
                }, '*');
    
            } catch (e) {
                console.error('Failed to get LLM completion:', e);
                sourceIframeWindow.postMessage({
                    type: 'llm-error',
                    error: e.message,
                    requestId: requestId
                }, '*');
            }
            break;
        
        case 'request-tts':
            if (!text || !requestId) {
                console.error('Received invalid TTS request.', event.data);
                return;
            }

            console.log(`Received request for TTS: "${text}" (requestId: ${requestId})`);

            try {
                const result = await websim.textToSpeech({
                    text: text,
                    voice: "en-female" // A reasonable default
                });

                console.log(`Generated TTS audio: ${result.url}`);

                sourceIframeWindow.postMessage({
                    type: 'tts-generated',
                    audioUrl: result.url,
                    requestId: requestId
                }, '*');

            } catch (e) {
                console.error('Failed to generate TTS audio:', e);
                sourceIframeWindow.postMessage({
                    type: 'tts-error',
                    error: e.message,
                    requestId: requestId
                }, '*');
            }
            break;
    }
});

// Add keydown listener to prevent scrolling when locked
window.addEventListener('keydown', (event) => {
    if (isScrollLocked && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
    }
});