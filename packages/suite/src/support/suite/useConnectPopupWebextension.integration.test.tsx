import { act, renderHook } from '@testing-library/react';

import { CORE_CALL, POPUP } from '@trezor/connect';
import { WEBEXTENSION_SUITE_WEB_CHANNEL } from '@trezor/connect-common';

import { useConnectPopupWebextension } from './useConnectPopupWebextension';

const mockRequestPopupCall = jest.fn();
const mockDispatch = jest.fn();

jest.mock('@trezor/dependency-injection', () => ({
    useServices: () => ({ dispatch: mockDispatch, requestPopupCall: mockRequestPopupCall }),
}));
jest.mock('#src/hooks/suite/useSelector', () => ({
    useSelector: () => 'ready',
}));

const EXTENSION_ID = 'abcdefghijklmnopabcdefghijklmnop';
const channel = {
    here: WEBEXTENSION_SUITE_WEB_CHANNEL.webextension,
    peer: WEBEXTENSION_SUITE_WEB_CHANNEL.suiteWeb,
};
const messageHash = (message: unknown) =>
    `#extension-id=${EXTENSION_ID}&message=${encodeURIComponent(JSON.stringify(message))}`;
const receive = (message: unknown) =>
    act(() => {
        window.history.pushState({}, '', `/${messageHash(message)}`);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

describe('H5 webextension popup source integration', () => {
    beforeEach(() => {
        Object.defineProperty(globalThis, 'chrome', {
            configurable: true,
            value: { runtime: { sendMessage: jest.fn() } },
        });
        mockRequestPopupCall.mockReset().mockResolvedValue({ success: true, payload: [] });
        mockDispatch.mockReset();
    });

    it('ignores a popup URL with an invalid Chromium extension id', () => {
        window.history.pushState({}, '', '/#extension-id=invalid-extension-id');

        renderHook(() => useConnectPopupWebextension());

        expect(mockRequestPopupCall).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('passes the handshake identity into the real popup-call boundary', async () => {
        const handshake = {
            type: POPUP.HANDSHAKE,
            id: 'handshake-1',
            channel,
            payload: {
                manifest: { appName: 'Trusted Wallet (integration test)' },
                version: '1.0.0',
                requestedPermissions: [{ permission: 'read_xpub' }],
            },
        };
        window.history.pushState({}, '', `/${messageHash(handshake)}`);

        renderHook(() => useConnectPopupWebextension());

        await act(async () => {
            await Promise.resolve();
        });

        receive({
            type: CORE_CALL,
            id: 'call-1',
            channel,
            payload: { method: 'getFeatures' },
        });

        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(mockRequestPopupCall).toHaveBeenCalledTimes(1);
        expect(mockRequestPopupCall).toHaveBeenCalledWith(
            expect.objectContaining({
                method: 'getFeatures',
                source: {
                    type: 'web',
                    origin: EXTENSION_ID,
                    manifest: {
                        appName: 'Trusted Wallet (integration test)',
                        npmVersion: '1.0.0',
                    },
                    requestedPermissions: [{ permission: 'read_xpub' }],
                },
                signal: expect.any(AbortSignal),
            }),
        );
    });
});
