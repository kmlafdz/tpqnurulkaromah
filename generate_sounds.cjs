const fs = require('fs');
const path = require('path');

function writeWav(filename, frequency, duration, type = 'sine') {
  const sampleRate = 8000;
  const numSamples = sampleRate * duration;
  const buffer = Buffer.alloc(44 + numSamples);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + numSamples, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size
  buffer.writeUInt16LE(1, 20);  // AudioFormat (1 = PCM)
  buffer.writeUInt16LE(1, 22);  // NumChannels (1 = Mono)
  buffer.writeUInt32LE(sampleRate, 24); // SampleRate
  buffer.writeUInt32LE(sampleRate, 28); // ByteRate (SampleRate * 1)
  buffer.writeUInt16LE(1, 32);  // BlockAlign
  buffer.writeUInt16LE(8, 34);  // BitsPerSample (8-bit)
  buffer.write('data', 36);
  buffer.writeUInt32LE(numSamples, 40);

  // Generate samples
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    if (type === 'sine') {
      sample = Math.sin(2 * Math.PI * frequency * t);
    } else if (type === 'sawtooth') {
      sample = 2 * (t * frequency - Math.floor(t * frequency + 0.5));
    }
    
    // Scale to 8-bit unsigned (0-255)
    // Add quick fade out to prevent clicks
    const fadeOutStart = numSamples * 0.8;
    let envelope = 1.0;
    if (i > fadeOutStart) {
      envelope = 1.0 - (i - fadeOutStart) / (numSamples - fadeOutStart);
    }
    const val = Math.floor((sample * envelope * 127) + 128);
    buffer.writeUInt8(val, 44 + i);
  }

  const dir = path.dirname(filename);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filename, buffer);
}

writeWav(path.join(__dirname, 'public', 'sounds', 'success.wav'), 1000, 0.15, 'sine');
writeWav(path.join(__dirname, 'public', 'sounds', 'error.wav'), 180, 0.25, 'sawtooth');
console.log('Sounds generated successfully!');
