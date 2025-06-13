const feedContainer = document.getElementById('feed-container');
const loadingIndicator = document.getElementById('loading');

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
    return itemContent;
}

export function updateFeedItem(item, prompt, htmlContent, project = null, author = null) {
    const promptInfo = item.querySelector('.prompt-info');
    const iframe = item.querySelector('.sandbox-frame');

    if (iframe && htmlContent) {
        iframe.srcdoc = htmlContent;

        // Store data for liking on the parent .feed-item element
        const feedItemContainer = item.parentElement;
        if (feedItemContainer) {
            const dataToStore = { prompt, htmlContent, project, author };
            feedItemContainer.dataset.likeData = JSON.stringify(dataToStore);
            // Use project ID for projects, prompt text for generated items as a unique key
            feedItemContainer.dataset.itemId = project ? project.id : prompt;
        }

        if (promptInfo && prompt) {
            promptInfo.dataset.fullText = prompt;
            // Reset state for recycled elements
            promptInfo.classList.remove('expanded', 'expandable');

            if (prompt.length > 512) {
                const truncatedText = prompt.substring(0, 512) + '...';
                promptInfo.textContent = truncatedText;
                promptInfo.dataset.truncatedText = truncatedText;
                promptInfo.classList.add('expandable');
            } else {
                promptInfo.textContent = prompt;
            }
        } else if (promptInfo) {
            promptInfo.textContent = ''; // Hide if no prompt
        }
    } else {
        item.style.backgroundColor = '#333';
        if (iframe) {
            iframe.srcdoc = `<div style="color: black; padding: 20px; font-family: sans-serif;"><h2>Error</h2><p>Could not load content for prompt:</p><p><em>${prompt || ''}</em></p></div>`;
        }
        if (promptInfo) {
            promptInfo.textContent = `Error: Could not load content for "${prompt || ''}"`;
            promptInfo.classList.remove('expanded', 'expandable');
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