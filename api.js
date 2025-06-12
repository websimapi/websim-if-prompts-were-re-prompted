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

export async function generateWebApp(prompt) {
    try {
        console.log(`Generating web app for prompt: "${prompt}"`);
        const completion = await websim.chat.completions.create({
            messages: [{
                role: 'system',
                content: `You are an expert web developer specializing in creating single-file, interactive web experiences.
Generate a complete, self-contained HTML document based on the user's prompt.
The HTML should include all necessary CSS within a <style> tag and all JavaScript within a <script> tag.
Do NOT include <html>, <head>, or <body> tags. The code you generate will be placed inside the body of an iframe.
Ensure the CSS makes the content fill the available space and is visually appealing. Use modern CSS like flexbox or grid.
The JavaScript should make the experience interactive and engaging.
Keep the code concise and creative. Do not use external libraries or assets.

IMPORTANT: If you use <img> tags, you must implement a fallback mechanism for broken images.
1. Give each <img> tag a unique id (e.g., id="image-1").
2. Add an onerror attribute to each <img> tag. The onerror should call a function, e.g., handleImageError(this).
3. Provide a descriptive alt tag for each image. This will be used as a prompt to generate a replacement.
4. In your <script> tag, implement the handleImageError function. This function should send a message to the parent window: \`window.parent.postMessage({ type: 'request-image', prompt: imageElement.alt, imageId: imageElement.id }, '*')\`.
5. Also in your <script>, add an event listener for messages from the parent: \`window.addEventListener('message', (event) => { ... });\`.
6. This listener should check for \`event.data.type === 'image-generated'\`. If so, it should find the image by its ID (\`document.getElementById(event.data.imageId)\`) and set its src to \`event.data.imageUrl\`.

Example of an image tag: <img src="some-url.jpg" alt="A beautiful sunset" id="image-1" onerror="handleImageError(this)">

Example of the script logic to include:
<script>
function handleImageError(img) {
  // To prevent infinite loops if the generated image also fails.
  if (img.dataset.retried) return;
  img.dataset.retried = 'true';

  window.parent.postMessage({
    type: 'request-image',
    prompt: img.alt || 'A random beautiful image',
    imageId: img.id
  }, '*');
}

window.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'image-generated' && event.data.imageId) {
    const imgElement = document.getElementById(event.data.imageId);
    if (imgElement) {
      imgElement.src = event.data.imageUrl;
    }
  }
});
// ... your other script code
</script>

Respond ONLY with a JSON object following this schema: { "html": "<your single file html content>" }`,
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