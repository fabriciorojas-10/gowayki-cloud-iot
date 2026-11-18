package pe.gowayki.pagos.adapter.in.web.mvc;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

/** Protege /backoffice/** exigiendo sesión con token interno. */
@Component
public class BackofficeAuthInterceptor implements HandlerInterceptor {
    public static final String ATTR = "BACKOFFICE_OK";

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        HttpSession session = request.getSession(false);
        if (session != null && Boolean.TRUE.equals(session.getAttribute(ATTR))) {
            return true;
        }
        response.sendRedirect("/backoffice/login");
        return false;
    }
}
