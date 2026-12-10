export const restoreSession = async ({
  profileRequest,
  cachedUser,
  onAuthenticated,
  onUnauthenticated,
  onConnectionError,
}) => {
  try {
    const response = await profileRequest();
    onAuthenticated(response.data);
    return 'authenticated';
  } catch (error) {
    const status = error.response?.status;
    if (status === 401 || status === 403) {
      onUnauthenticated();
      return 'invalid';
    }

    onAuthenticated(cachedUser);
    if (!error.response) {
      onConnectionError('Cannot reach the server. Your saved session has been kept.');
    } else if (status >= 500) {
      onConnectionError('The server is temporarily unavailable. Your saved session has been kept.');
    } else {
      onConnectionError('Could not verify your session. Your saved session has been kept.');
    }
    return 'unverified';
  }
};
