import { state } from './state.js';
import { fetchNewPrompts, generateWebApp, fetchFollowingProjects } from './api.js';
import { createFeedItemElement, updateFeedItem, showLoading, hideLoading, updateLikeButtonState, showFinalError } from './ui.js';
import { getLikedItems, isLiked, removeLike } from './liked.js';

const feedContainer = document.getElementById('feed-container');
const likedFeedContainer = document.getElementById('liked-feed-container');

const MIN_AHEAD_BUFFER = 7;
const BATCH_SIZE = 10;

async function regenerateItem(elements, originalPrompt, project, author) {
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
    
    if (elements.promptInfoElement) {
        elements.promptInfoElement.textContent = 'Regenerating...';
    }
    const existingHtml = elements.iframe ? elements.iframe.srcdoc : null; 

    if (elements.iframe) {
        elements.iframe.srcdoc = '<div style="display:flex;justify-content:center;align-items:center;height:100%;font-family:sans-serif;color:#888;"><h2>Regenerating...</h2></div>';
    }

    const feedItemContainer = elements.itemElement.parentElement;
    const oldItemId = feedItemContainer.dataset.itemId;

    const htmlContent = await generateWebApp(newPrompt, existingHtml);
    updateFeedItem(elements, newPrompt, htmlContent, project, author);

    if (isLiked(oldItemId)) {
        removeLike(oldItemId);
        state.likedFeedBuilt = false; 
        console.log(`Unliked old item after regeneration: ${oldItemId}`);
        updateLikeButtonState();
    }
}

async function createAndAppendItem() {
    if (state.itemsQueue.length === 0) {
        await fetchAndQueueItems();
        if (state.itemsQueue.length === 0) {
            console.log("Queue is still empty. Cannot create item.");
            return;
        }
    }
    const item = state.itemsQueue.shift();
    if (!item) return;

    if (item.type === 'generated') {
        const prompt = item.data;
        const elements = createFeedItemElement(state.user, null, feedContainer);
        
        elements.regenerateButton?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            regenerateItem(elements, prompt, null, state.user);
        });
        
        const htmlContent = await generateWebApp(prompt);
        updateFeedItem(elements, prompt, htmlContent, null, state.user);

    } else if (item.type === 'project') {
        const projectData = item.data;
        const author = projectData.project.created_by;
        const project = projectData.project;
        
        const elements = createFeedItemElement(author, project, feedContainer);
        const prompt = projectData.site.prompt.text;

        elements.regenerateButton?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            regenerateItem(elements, prompt, project, author);
        });

        const htmlContent = await generateWebApp(prompt);
        updateFeedItem(elements, prompt, htmlContent, project, author);
    }
}

export async function fetchAndQueueItems() {
    if (state.isFetching) return;
    state.isFetching = true;
    console.log('Fetching new items...');

    try {
        const promises = [];
        promises.push(fetchNewPrompts(state.user, BATCH_SIZE));
        
        if (state.user && state.hasMoreFollowedProjects) {
            promises.push(fetchFollowingProjects(state.user, BATCH_SIZE, state.followingCursor));
        }

        const results = await Promise.all(promises);
        const prompts = results[0] || [];
        
        const followedResult = (state.user && state.hasMoreFollowedProjects) ? results[1] : null;
        let followedProjects = [];

        if (followedResult) {
            followedProjects = followedResult.projects || [];
            if (followedResult.meta) {
                state.followingCursor = followedResult.meta.end_cursor;
                state.hasMoreFollowedProjects = followedResult.meta.has_next_page;
            } else {
                state.hasMoreFollowedProjects = false;
            }
        }
        
        const newItems = [];
        newItems.push(...prompts.map(p => ({ type: 'generated', data: p })));
        
        const newFollowedProjects = followedProjects.filter(p => {
            const isValid = p.project && p.site && p.site.prompt && p.site.prompt.text;
            if (!isValid) return false;
            if (state.processedProjectIds.has(p.project.id)) {
                console.log(`Skipping duplicate project: ${p.project.title || p.project.id}`);
                return false;
            }
            return true;
        });

        newFollowedProjects.forEach(p => state.processedProjectIds.add(p.project.id));
        newItems.push(...newFollowedProjects.map(p => ({ type: 'project', data: p })));

        if (newItems.length === 0) {
            console.log("No new items fetched.");
             if (state.user && !state.hasMoreFollowedProjects) {
                console.log("No more projects from followed users.");
            }
            return;
        }
        
        for (let i = newItems.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [newItems[i], newItems[j]] = [newItems[j], newItems[i]];
        }

        state.itemsQueue.push(...newItems);
        console.log(`Added ${newItems.length} new items. Queue size: ${state.itemsQueue.length}`);

    } catch (e) {
        console.error('Error fetching more items:', e);
    } finally {
        state.isFetching = false;
    }
}


export async function populateInitialFeed() {
    await fetchAndQueueItems();

    if (state.itemsQueue.length === 0) {
        showFinalError('Could not generate feed. Please try again later.');
        return false;
    }
    
    const initialItemsCount = Math.min(MIN_AHEAD_BUFFER, state.itemsQueue.length);
    const initialPromises = [];
    for (let i = 0; i < initialItemsCount; i++) {
        initialPromises.push(createAndAppendItem());
    }
    await Promise.all(initialPromises);
    return true;
}


export async function handleScroll() {
    updateLikeButtonState();
    if (state.isFetching || state.isScrollLocked || state.currentFeedMode !== 'main') return;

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


async function showLikedFeed() {
    state.currentFeedMode = 'liked';
    console.log('Switching to liked feed.');
    state.isFetching = true;
    feedContainer.removeEventListener('scroll', handleScroll);

    state.mainFeedScrollTop = feedContainer.scrollTop;

    if (!state.likedFeedBuilt) {
        showLoading('Loading your liked items...');
        likedFeedContainer.innerHTML = ''; 

        const likedItems = getLikedItems().reverse(); 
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
                const elements = createFeedItemElement(author, project, likedFeedContainer);
                
                elements.regenerateButton?.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    regenerateItem(elements, prompt, project, author);
                });
                
                updateFeedItem(elements, prompt, htmlContent, project, author);
            }
        }
        state.likedFeedBuilt = true;
        hideLoading();
    }
    
    feedContainer.style.display = 'none';
    likedFeedContainer.style.display = 'block';

    feedContainer.style.overflowY = 'scroll';
    likedFeedContainer.style.overflowY = state.isScrollLocked ? 'hidden' : 'scroll';
    
    likedFeedContainer.scrollTop = 0;
    updateLikeButtonState();
    state.isFetching = false;
}

async function showMainFeed() {
    state.currentFeedMode = 'main';
    console.log('Switching to main feed.');
    
    showLoading('Returning to main feed...');

    likedFeedContainer.style.display = 'none';
    feedContainer.style.display = 'block';

    likedFeedContainer.style.overflowY = 'scroll'; 
    feedContainer.style.overflowY = state.isScrollLocked ? 'hidden' : 'scroll';
    
    feedContainer.scrollTop = state.mainFeedScrollTop;
    
    hideLoading();
    feedContainer.addEventListener('scroll', handleScroll, { passive: true });
    updateLikeButtonState();
    
    state.isFetching = false;
}

export async function handleFeedToggle(e) {
    e.preventDefault();
    if (state.isFetching) return;

    if (state.currentFeedMode === 'main') {
        await showLikedFeed();
    } else {
        await showMainFeed();
    }
}