export const state = {
    isFetching: false,
    itemsQueue: [],
    user: null,
    followingCursor: null,
    hasMoreFollowedProjects: true,
    processedProjectIds: new Set(),
    isScrollLocked: false,
    currentFeedMode: 'main', // 'main' or 'liked'
    mainFeedScrollTop: 0,
    likedFeedBuilt: false,
};