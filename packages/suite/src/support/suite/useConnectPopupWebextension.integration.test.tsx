import { act, renderHook } from '@testing-library/react';

import { selectSuiteLifecycleStatus } from '@suite/suite-lifecycle';
import { CORE_CALL, POPUP } from '@trezor/connect';
import { WEBEXTENSION_SUITE_WEB_CHANNEL } from '@trezor/connect-common';

import { useConnectPopupWebextension } from './useConnectPopupWebextension';

const requestPopupCall = jest.fn();
const dispatch = jest.fn();

jest.mock('@trezor/dependency-injection', () => ({
    useServices: () => ({ dispatch, requestPopupCall }),
}));
jest.mock('#src/hooks/suite/useSelector', () => ({
    useSelector: (selector: unknown) =>
        selector === selectSuiteLifecycleStatus ? 'ready' : undefined,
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
        requestPopupCall.mockReset().mockResolvedValue({ success: true, payload: [] });
        dispatch.mockReset();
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

        expect(requestPopupCall).toHaveBeenCalledTimes(1);
        expect(requestPopupCall).toHaveBeenCalledWith(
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
