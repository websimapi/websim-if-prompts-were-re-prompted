export function initializeIframeBus() {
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
}