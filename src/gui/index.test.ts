import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { GUIServer } from './index.js';
import * as http from 'http';

describe('Task 13: GUI Implementation', () => {
  let server: GUIServer;
  const testPort = 3001;

  beforeEach(() => {
    server = new GUIServer(testPort);
  });

  afterEach(() => {
    server.stop();
  });

  describe('Task 13.1: GUI framework setup', () => {
    it('should start HTTP server on specified port', (done) => {
      server.start();

      // Give server time to start
      setTimeout(() => {
        http.get(`http://localhost:${testPort}/`, (res) => {
          expect(res.statusCode).toBe(200);
          done();
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });

    it('should serve index.html at root path', (done) => {
      server.start();

      setTimeout(() => {
        http.get(`http://localhost:${testPort}/`, (res) => {
          expect(res.statusCode).toBe(200);
          expect(res.headers['content-type']).toContain('text/html');
          
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          
          res.on('end', () => {
            expect(data).toContain('ExpressVPN Simulator');
            expect(data).toContain('Transition Matrix');
            done();
          });
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });

    it('should serve CSS files', (done) => {
      server.start();

      setTimeout(() => {
        http.get(`http://localhost:${testPort}/styles.css`, (res) => {
          expect(res.statusCode).toBe(200);
          expect(res.headers['content-type']).toContain('text/css');
          done();
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });

    it('should serve JavaScript files', (done) => {
      server.start();

      setTimeout(() => {
        http.get(`http://localhost:${testPort}/app.js`, (res) => {
          expect(res.statusCode).toBe(200);
          expect(res.headers['content-type']).toContain('text/javascript');
          done();
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });

    it('should return 404 for non-existent files', (done) => {
      server.start();

      setTimeout(() => {
        http.get(`http://localhost:${testPort}/nonexistent.html`, (res) => {
          expect(res.statusCode).toBe(404);
          done();
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });

    it('should stop server gracefully', () => {
      server.start();
      expect(() => server.stop()).not.toThrow();
    });
  });

  describe('Task 13.2-13.6: GUI features', () => {
    it('should have 7x7 transition matrix grid in HTML', (done) => {
      server.start();

      setTimeout(() => {
        http.get(`http://localhost:${testPort}/`, (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          
          res.on('end', () => {
            // Check for matrix table
            expect(data).toContain('transitionMatrix');
            expect(data).toContain('matrix-table');
            done();
          });
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });

    it('should have validation status display', (done) => {
      server.start();

      setTimeout(() => {
        http.get(`http://localhost:${testPort}/`, (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          
          res.on('end', () => {
            expect(data).toContain('validationStatus');
            expect(data).toContain('validation-status');
            done();
          });
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });

    it('should have file operation buttons', (done) => {
      server.start();

      setTimeout(() => {
        http.get(`http://localhost:${testPort}/`, (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          
          res.on('end', () => {
            expect(data).toContain('loadBtn');
            expect(data).toContain('saveBtn');
            expect(data).toContain('applyBtn');
            done();
          });
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });

    it('should have output format editor', (done) => {
      server.start();

      setTimeout(() => {
        http.get(`http://localhost:${testPort}/`, (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          
          res.on('end', () => {
            expect(data).toContain('Output Format');
            expect(data).toContain('statusTemplate');
            expect(data).toContain('monitorTemplate');
            expect(data).toContain('connectTemplate');
            expect(data).toContain('disconnectTemplate');
            done();
          });
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });

    it('should have cell editor modal', (done) => {
      server.start();

      setTimeout(() => {
        http.get(`http://localhost:${testPort}/`, (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          
          res.on('end', () => {
            expect(data).toContain('cellModal');
            expect(data).toContain('probability');
            expect(data).toContain('minDwellTime');
            expect(data).toContain('maxDwellTime');
            done();
          });
        }).on('error', (err) => {
          done(err);
        });
      }, 100);
    });
  });
});
