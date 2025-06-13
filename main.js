import { state } from './state.js';
import { initializeControls, updateLikeButtonState, hideLoading, showLoading } from './ui.js';
import { populateInitialFeed, handleScroll, handleFeedToggle } from './feed.js';
import { initializeIframeBus } from './iframe-bus.js';

const feedContainer = document.getElementById('feed-container');

async function main() {
    initializeControls(handleFeedToggle);
    initializeIframeBus();

    try {
        const user = await websim.getUser();
        state.user = user;
        if (user) {
            showLoading(`Building your personalized feed, @${user.username}...`);
        } else {
            showLoading('Building your feed...');
        }
    } catch (e) {
        console.log("Could not get user, continuing as anonymous.");
        showLoading('Building your feed...');
    }
    
    const success = await populateInitialFeed();

    if (success) {
        hideLoading();
        updateLikeButtonState();
        feedContainer.addEventListener('scroll', handleScroll, { passive: true });
    }
}

main();