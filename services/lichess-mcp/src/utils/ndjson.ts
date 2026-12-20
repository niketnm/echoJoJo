export async function* parseNDJSON(
    stream: ReadableStream<Uint8Array>
): AsyncGenerator<unknown> {

    const reader = stream.getReader();

    const decoder = new TextDecoder();

    let buffer = "";

    let totalBytes = 0;

    try {

        while (true) {

            const { done, value } = await reader.read();

            if (done) {

                buffer += decoder.decode();

                break;
            }

            totalBytes += value.byteLength;

            if (totalBytes > 2_000_000) {

                throw new Error("Response size limit exceeded");
            }

            buffer += decoder.decode(value, {
                stream: true
            });

            const lines = buffer.split("\n");

            buffer = lines.pop() ?? "";

            for (const line of lines) {

                if (line.trim()) {

                    yield JSON.parse(line);
                }
            }
        }

        if (buffer.trim()) {

            yield JSON.parse(buffer);
        }

    } finally {

        await reader.cancel().catch(() => {});

        reader.releaseLock();
    }
}