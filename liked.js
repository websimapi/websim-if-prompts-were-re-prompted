const LIKED_ITEMS_KEY = 'reprompted_liked_items';

/**
 * Retrieves the list of liked items from localStorage.
 * @returns {Array} An array of liked item data objects.
 */
export function getLikedItems() {
    try {
        const items = localStorage.getItem(LIKED_ITEMS_KEY);
        return items ? JSON.parse(items) : [];
    } catch (e) {
        console.error('Error reading liked items from localStorage', e);
        return [];
    }
}

/**
 * Saves a list of items to localStorage.
 * @param {Array} items - The array of items to save.
 */
function saveLikedItems(items) {
    try {
        localStorage.setItem(LIKED_ITEMS_KEY, JSON.stringify(items));
    } catch (e) {
        console.error('Error saving liked items to localStorage', e);
    }
}

/**
 * Checks if an item is liked based on its unique ID.
 * @param {string} itemId - The ID of the item (project ID or prompt text).
 * @returns {boolean} True if the item is liked, false otherwise.
 */
export function isLiked(itemId) {
    if (!itemId) return false;
    const items = getLikedItems();
    return items.some(item => (item.project ? item.project.id : item.prompt) === itemId);
}

/**
 * Adds an item to the liked list in localStorage.
 * @param {object} itemData - The data object of the item to like.
 */
export function addLike(itemData) {
    if (!itemData) return;
    const items = getLikedItems();
    const itemId = itemData.project ? itemData.project.id : itemData.prompt;
    
    // Avoid duplicates
    if (!items.some(item => (item.project ? item.project.id : item.prompt) === itemId)) {
        items.push(itemData);
        saveLikedItems(items);
    }
}

/**
 * Removes an item from the liked list in localStorage.
 * @param {string} itemId - The ID of the item to unlike.
 */
export function removeLike(itemId) {
    if (!itemId) return;
    let items = getLikedItems();
    items = items.filter(item => (item.project ? item.project.id : item.prompt) !== itemId);
    saveLikedItems(items);
}