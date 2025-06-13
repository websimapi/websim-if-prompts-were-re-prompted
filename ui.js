import { state } from './state.js';
import { getLikedItems, isLiked, addLike, removeLike } from './liked.js';

const feedContainer = document.getElementById('feed-container');
const likedFeedContainer = document.getElementById('liked-feed-container');
const loadingIndicator = document.getElementById('loading');
const lockButton = document.getElementById('lock-button');
const likeButton = document.getElementById('like-button');
const controlsContainer = document.getElementById('top-right-controls');
const toggleControlsButton = document.getElementById('toggle-controls-button');

export function createFeedItemElement(user, project, targetContainer) {
    const itemContent = document.createElement('div');
    itemContent.className = 'feed-item-content';

    const regenerateButton = document.createElement('button');
    regenerateButton.className = 'regenerate-button';
    regenerateButton.innerHTML = '🔄';
    regenerateButton.title = 'Regenerate this item';
    itemContent.appendChild(regenerateButton);

    let containerElement;

    if (project) {
        const linkWrapper = document.createElement('a');
        linkWrapper.href = `https://websim.com/p/${project.id}`;
        linkWrapper.target = '_blank';
        linkWrapper.className = 'feed-item';
        linkWrapper.appendChild(itemContent);
        containerElement = linkWrapper;
    } else {
        containerElement = document.createElement('div');
        containerElement.className = 'feed-item';
        containerElement.appendChild(itemContent);
    }
    
    const iframe = document.createElement('iframe');
    iframe.className = 'sandbox-frame';
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    itemContent.appendChild(iframe);

    const promptInfo = document.createElement('div');
    promptInfo.className = 'prompt-info';
    promptInfo.textContent = 'Generating...';
    
    promptInfo.addEventListener('click', (e) => {
        if (promptInfo.classList.contains('expandable')) {
            // Prevent link navigation if item is a project and we're clicking the expandable text
            e.preventDefault();
            e.stopPropagation();

            if (promptInfo.classList.contains('expanded')) {
                // Collapse
                promptInfo.textContent = promptInfo.dataset.truncatedText;
                promptInfo.classList.remove('expanded');
            } else {
                // Expand
                promptInfo.textContent = promptInfo.dataset.fullText;
                promptInfo.classList.add('expanded');
            }
        }
    });

    itemContent.appendChild(promptInfo);
    
    if (user) {
        const userInfo = document.createElement('div');
        userInfo.className = 'user-info';
        
        const userProfileLink = document.createElement('a');
        userProfileLink.href = `https://websim.com/@${user.username}`;
        userProfileLink.target = '_blank';
        userProfileLink.className = 'user-profile-link';

        const userAvatar = document.createElement('img');
        userAvatar.src = user.avatar_url || `https://images.websim.com/avatar/${user.username}`;
        const userName = document.createElement('span');
        userName.textContent = `@${user.username}`;
        
        userProfileLink.appendChild(userAvatar);
        userProfileLink.appendChild(userName);
        userInfo.appendChild(userProfileLink);
        itemContent.appendChild(userInfo);
    }

    targetContainer.appendChild(containerElement);
    const itemElement = containerElement;
    const regenerateButtonElement = itemElement.querySelector('.regenerate-button');
    const promptInfoElement = itemElement.querySelector('.prompt-info');
    
    return {
        itemElement: itemContent,
        regenerateButton: regenerateButtonElement,
        promptInfoElement,
        iframe: itemElement.querySelector('.sandbox-frame'),
    };
}

export function updateFeedItem(elements, prompt, htmlContent, project = null, author = null) {
    const { itemElement, iframe, promptInfoElement } = elements;

    if (iframe && htmlContent) {
        iframe.srcdoc = htmlContent;

        // Store data for liking on the parent .feed-item element
        const feedItemContainer = itemElement.parentElement;
        if (feedItemContainer) {
            const dataToStore = { prompt, htmlContent, project, author };
            feedItemContainer.dataset.likeData = JSON.stringify(dataToStore);
            // Use project ID for projects, prompt text for generated items as a unique key
            feedItemContainer.dataset.itemId = project ? project.id : prompt;
        }

        if (promptInfoElement && prompt) {
            promptInfoElement.dataset.fullText = prompt;
            // Reset state for recycled elements
            promptInfoElement.classList.remove('expanded', 'expandable');

            if (prompt.length > 512) {
                const truncatedText = prompt.substring(0, 512) + '...';
                promptInfoElement.textContent = truncatedText;
                promptInfoElement.dataset.truncatedText = truncatedText;
                promptInfoElement.classList.add('expandable');
            } else {
                promptInfoElement.textContent = prompt;
            }
        } else if (promptInfoElement) {
            promptInfoElement.textContent = ''; // Hide if no prompt
        }
    } else {
        itemElement.style.backgroundColor = '#333';
        if (iframe) {
            iframe.srcdoc = `<div style="color: black; padding: 20px; font-family: sans-serif;"><h2>Error</h2><p>Could not load content for prompt:</p><p><em>${prompt || ''}</em></p></div>`;
        }
        if (promptInfoElement) {
            promptInfoElement.textContent = `Error: Could not load content for "${prompt || ''}"`;
            promptInfoElement.classList.remove('expanded', 'expandable');
        }
    }
}

export function showLoading(message) {
    const p = loadingIndicator.querySelector('p');
    if (p) p.textContent = message;
    loadingIndicator.classList.remove('hidden');
}

export function hideLoading() {
    loadingIndicator.classList.add('hidden');
}

export function showFinalError(message) {
    const p = loadingIndicator.querySelector('p');
    const spinner = loadingIndicator.querySelector('.spinner');
    if (p) p.textContent = message;
    if (spinner) spinner.style.display = 'none';
    loadingIndicator.classList.remove('hidden');
}

export function getCurrentFeedItem() {
    const activeContainer = state.currentFeedMode === 'main' ? feedContainer : likedFeedContainer;
    if (!activeContainer) return null;
    const currentItemIndex = Math.round(activeContainer.scrollTop / window.innerHeight);
    return activeContainer.children[currentItemIndex];
}

export function updateLikeButtonState() {
    if (!likeButton) return;

    if (state.currentFeedMode === 'liked') {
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
    if (state.currentFeedMode === 'liked') return; // Can't like/unlike in liked feed
    state.likedFeedBuilt = false; // Mark liked feed as dirty so it rebuilds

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

export function initializeControls(onFeedToggle) {
    if (toggleControlsButton && controlsContainer) {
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

    if (lockButton) {
        lockButton.addEventListener('click', () => {
            state.isScrollLocked = !state.isScrollLocked;
            const activeContainer = state.currentFeedMode === 'main' ? feedContainer : likedFeedContainer;

            if (state.isScrollLocked) {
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
    
    if (likeButton) {
        likeButton.addEventListener('click', handleLikeClick);
        likeButton.addEventListener('contextmenu', onFeedToggle);
    }
}