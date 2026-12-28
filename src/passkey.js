// Runs next to every website on a Mac. When a page asks for a passkey, it asks
// Cargo, which shows a code for your phone. The page gets the same objects it
// would get from any browser. Offers inside a form go to Chromium as before.
const { contextBridge, ipcRenderer } = require('electron');

if (window == window.top && window.isSecureContext && /^https?:$/.test(location.protocol)) {
  contextBridge.executeInMainWorld({
    func: (ask, stop, here) => {
      const {
        CredentialsContainer,
        PublicKeyCredential,
        AuthenticatorAssertionResponse,
        AuthenticatorAttestationResponse
      } = window;
      if (!CredentialsContainer || !PublicKeyCredential) return;
      // Electron's native macOS provider talks to Apple Passwords and other
      // system passkey providers. Keep those requests in Chromium when enabled.
      if (window.electronAPI?.nativePasskeys) return;
      const text = data =>
        new Uint8Array(
          ArrayBuffer.isView(data)
            ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
            : data
        ).toBase64({ alphabet: 'base64url', omitPadding: true });
      const bytes = data => Uint8Array.fromBase64(data, { alphabet: 'base64url' }).buffer;
      const make = (type, values) =>
        Object.create(
          type.prototype,
          Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value, enumerable: true }]))
        );

      const wishes = {
        get: o => ({
          site: o.rpId,
          challenge: text(o.challenge),
          verify: o.userVerification,
          credentials: [...(o.allowCredentials || [])].map(c => ({ id: text(c.id) }))
        }),
        create: o => ({
          site: o.rp.id,
          name: o.rp.name,
          challenge: text(o.challenge),
          proof: o.attestation,
          kinds: [...o.pubKeyCredParams].map(p => p.alg),
          user: { id: text(o.user.id), name: o.user.name, label: o.user.displayName },
          credentials: [...(o.excludeCredentials || [])].map(c => ({ id: text(c.id) }))
        })
      };

      const credential = (kind, o, a) => {
        const ways = a.here ? ['internal'] : ['hybrid', 'internal'];
        const place = a.here ? 'platform' : 'cross-platform';
        const json = { clientDataJSON: a.client, authenticatorData: a.data };
        const extra =
          kind == 'create' && o.extensions && o.extensions.credProps ? { credProps: { rk: true } } : {};
        let response;
        if (kind == 'get') {
          Object.assign(json, { signature: a.signature }, a.user ? { userHandle: a.user } : {});
          response = make(AuthenticatorAssertionResponse, {
            clientDataJSON: bytes(a.client),
            authenticatorData: bytes(a.data),
            signature: bytes(a.signature),
            userHandle: a.user ? bytes(a.user) : null
          });
        } else {
          Object.assign(
            json,
            { attestationObject: a.object, transports: ways, publicKeyAlgorithm: a.kind },
            a.key ? { publicKey: a.key } : {}
          );
          response = make(AuthenticatorAttestationResponse, {
            clientDataJSON: bytes(a.client),
            attestationObject: bytes(a.object),
            getAuthenticatorData: () => bytes(a.data),
            getTransports: () => [...ways],
            getPublicKey: () => (a.key ? bytes(a.key) : null),
            getPublicKeyAlgorithm: () => a.kind
          });
        }
        return make(PublicKeyCredential, {
          id: a.id,
          rawId: bytes(a.id),
          type: 'public-key',
          authenticatorAttachment: place,
          response,
          getClientExtensionResults: () => ({ ...extra }),
          toJSON: () => ({
            id: a.id,
            rawId: a.id,
            type: 'public-key',
            authenticatorAttachment: place,
            clientExtensionResults: { ...extra },
            response: json
          })
        });
      };

      for (const kind of ['get', 'create']) {
        CredentialsContainer.prototype[kind] = new Proxy(CredentialsContainer.prototype[kind], {
          apply(target, self, args) {
            const [wish] = args;
            const native = () => Reflect.apply(target, self, args);
            if (!wish || !wish.publicKey || wish.mediation == 'conditional') return native();
            const { publicKey: o, signal } = wish;
            let plain;
            // A wish Cargo cannot read gets Chromium's own error.
            try {
              plain = wishes[kind](o);
            } catch (err) {
              return native();
            }
            if (signal && signal.aborted) return Promise.reject(signal.reason);
            return new Promise((resolve, reject) => {
              const quit = () => {
                stop();
                reject(signal.reason);
              };
              if (signal) signal.addEventListener('abort', quit, { once: true });
              ask(kind, plain)
                .then(a => {
                  if (signal) signal.removeEventListener('abort', quit);
                  if (a.native) return resolve(native());
                  if (a.error)
                    return reject(
                      a.error.name == 'TypeError'
                        ? new TypeError(a.error.message)
                        : new DOMException(a.error.message, a.error.name)
                    );
                  resolve(credential(kind, o, a));
                })
                .catch(reject);
            });
          }
        });
      }

      // Websites ask this before they offer a passkey from another device.
      if (PublicKeyCredential.getClientCapabilities) {
        PublicKeyCredential.getClientCapabilities = new Proxy(PublicKeyCredential.getClientCapabilities, {
          apply: (target, self, args) =>
            Promise.all([Reflect.apply(target, self, args), here()]).then(([all, yes]) => ({
              ...all,
              hybridTransport: true,
              ...(yes ? { passkeyPlatformAuthenticator: true, userVerifyingPlatformAuthenticator: true } : {})
            }))
        });
      }
      const can = 'isUserVerifyingPlatformAuthenticatorAvailable';
      PublicKeyCredential[can] = new Proxy(PublicKeyCredential[can], {
        apply: (target, self, args) => Reflect.apply(target, self, args).then(yes => yes || here())
      });
    },
    args: [
      (kind, wish) => ipcRenderer.invoke('passkey', kind, wish),
      () => ipcRenderer.send('passkey-stop'),
      () => ipcRenderer.invoke('passkey-here')
    ]
  });
}
