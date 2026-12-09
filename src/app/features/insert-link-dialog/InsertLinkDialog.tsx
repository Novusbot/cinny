/*
Cinny Project
Copyright 2024-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import React, { FormEventHandler, KeyboardEventHandler, useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  Header,
  Icon,
  IconButton,
  Icons,
  Input,
  Modal,
  Overlay,
  OverlayBackdrop,
  OverlayCenter,
  Text,
  config,
} from 'folds';
import FocusTrap from 'focus-trap-react';
import { useDialogStack } from '../../hooks/useDialogStack';
import {
  useCloseInsertLinkDialog,
  useInsertLinkDialogState,
} from '../../state/hooks/insertLinkDialog';
import { InsertLinkDialogState } from '../../state/insertLinkDialog';
import { stopPropagation } from '../../utils/keyboard';

export type InsertLinkDialogProps = {
  state?: InsertLinkDialogState;
  requestClose?: () => void;
};

export function InsertLinkDialog(props?: InsertLinkDialogProps) {
  const hookState = useInsertLinkDialogState();
  const hookCloseDialog = useCloseInsertLinkDialog();
  const state = props?.state ?? hookState;
  const closeDialog = props?.requestClose ?? hookCloseDialog;

  const { mount, unmount } = useDialogStack();
  useEffect(() => {
    mount();
    return () => {
      unmount();
    };
  }, [mount, unmount]);

  const [text, setText] = useState(state?.initialText ?? '');
  const [url, setUrl] = useState(state?.initialUrl ?? '');

  const textInputRef = useRef<HTMLInputElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  if (!state) return null;

  const handleSubmit: FormEventHandler = (evt) => {
    evt.preventDefault();
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return;
    const trimmedText = text.trim();
    state.onInsert(trimmedText, trimmedUrl);
    closeDialog();
  };

  const handleKeyDown: KeyboardEventHandler = (evt) => {
    if (evt.key === 'Escape') {
      evt.preventDefault();
      closeDialog();
    }
  };

  return (
    <Overlay open backdrop={<OverlayBackdrop />}>
      <OverlayCenter>
        <FocusTrap
          focusTrapOptions={{
            initialFocus: () =>
              (state.initialText ? urlInputRef.current : textInputRef.current) ?? undefined,
            clickOutsideDeactivates: true,
            onDeactivate: closeDialog,
            escapeDeactivates: stopPropagation,
          }}
        >
          <Modal size="300" as={Dialog} variant="Surface" onKeyDown={handleKeyDown}>
            <Header
              size="500"
              style={{
                padding: `0 ${config.space.S200} 0 ${config.space.S400}`,
                borderBottomWidth: config.borderWidth.B300,
              }}
              variant="Surface"
            >
              <Box grow="Yes">
                <Text size="H4">Insert Link</Text>
              </Box>
              <IconButton size="300" radii="300" onClick={closeDialog}>
                <Icon src={Icons.Cross} />
              </IconButton>
            </Header>
            <Box
              as="form"
              onSubmit={handleSubmit}
              style={{ padding: config.space.S400 }}
              direction="Column"
              gap="400"
            >
              <Box direction="Column" gap="100">
                <Text size="L400">Text</Text>
                <Input
                  ref={textInputRef}
                  size="500"
                  variant="Background"
                  value={text}
                  onChange={(e) => setText(e.currentTarget.value)}
                  placeholder="Text"
                />
              </Box>
              <Box direction="Column" gap="100">
                <Text size="L400">Link</Text>
                <Input
                  ref={urlInputRef}
                  size="500"
                  variant="Background"
                  value={url}
                  onChange={(e) => setUrl(e.currentTarget.value)}
                  placeholder="https://example.com"
                  required
                />
              </Box>
              <Box direction="Row" gap="200" justifyContent="End">
                <Button type="button" variant="Secondary" fill="Soft" onClick={closeDialog}>
                  <Text size="B400">Cancel</Text>
                </Button>
                <Button type="submit" variant="Primary" disabled={!url.trim()}>
                  <Text size="B400">Insert</Text>
                </Button>
              </Box>
            </Box>
          </Modal>
        </FocusTrap>
      </OverlayCenter>
    </Overlay>
  );
}

export function InsertLinkDialogRenderer() {
  const state = useInsertLinkDialogState();

  if (!state) return null;
  return <InsertLinkDialog state={state} />;
}
