// 极简 WebSocket 客户端（只做验收需要的事：连接、发文本帧、收文本帧）
// 避免引入额外依赖，Windows 上无需编译
const net = require('net');
const crypto = require('crypto');
const { EventEmitter } = require('events');

class WsLite extends EventEmitter {
  constructor(url) {
    super();
    const u = new URL(url);
    this.host = u.hostname;
    this.port = Number(u.port || 80);
    this.pathname = u.pathname + (u.search || '');
    this.socket = null;
    this.buf = Buffer.alloc(0);
    this.handshaken = false;
  }

  open() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString('base64');
      const sock = net.connect(this.port, this.host, () => {
        sock.write(
          'GET ' + this.pathname + ' HTTP/1.1\r\n' +
          'Host: ' + this.host + ':' + this.port + '\r\n' +
          'Upgrade: websocket\r\n' +
          'Connection: Upgrade\r\n' +
          'Sec-WebSocket-Key: ' + key + '\r\n' +
          'Sec-WebSocket-Version: 13\r\n\r\n'
        );
      });
      this.socket = sock;
      sock.on('data', (chunk) => {
        this.buf = Buffer.concat([this.buf, chunk]);
        if (!this.handshaken) {
          const idx = this.buf.indexOf('\r\n\r\n');
          if (idx === -1) return;
          const head = this.buf.slice(0, idx).toString();
          if (!/101/.test(head)) return reject(new Error('握手失败: ' + head.split('\r\n')[0]));
          this.handshaken = true;
          this.buf = this.buf.slice(idx + 4);
          resolve();
        }
        this._drain();
      });
      sock.on('error', reject);
    });
  }

  _drain() {
    while (this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); offset = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); offset = 10; }
      const maskLen = masked ? 4 : 0;
      if (this.buf.length < offset + maskLen + len) return;
      let payload = this.buf.slice(offset + maskLen, offset + maskLen + len);
      if (masked) {
        const mask = this.buf.slice(offset, offset + 4);
        payload = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]));
      }
      this.buf = this.buf.slice(offset + maskLen + len);
      if (opcode === 1) this.emit('message', payload.toString());
      else if (opcode === 8) { this.emit('close'); return; }
      else if (opcode === 9) this._frame(10, payload); // ping → pong
    }
  }

  _frame(opcode, data) {
    const payload = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const mask = crypto.randomBytes(4);
    let header;
    if (payload.length < 126) {
      header = Buffer.alloc(2);
      header[1] = 0x80 | payload.length;
    } else if (payload.length < 65536) {
      header = Buffer.alloc(4);
      header[1] = 0x80 | 126;
      header.writeUInt16BE(payload.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(payload.length), 2);
    }
    header[0] = 0x80 | opcode;
    const masked = Buffer.from(payload.map((b, i) => b ^ mask[i % 4]));
    this.socket.write(Buffer.concat([header, mask, masked]));
  }

  send(text) { this._frame(1, text); }
  onMessage(fn) { this.on('message', fn); }
  close() { try { this._frame(8, ''); this.socket.end(); } catch (e) { /* ignore */ } }
}

module.exports = WsLite;
