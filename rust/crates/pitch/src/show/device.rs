use domain::ids::TeamId;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Device {
    pub has_reduced_motion: bool,
    pub is_phone: bool,
    pub pixel_ratio: f64,
}

impl Default for Device {
    fn default() -> Self {
        Self {
            has_reduced_motion: false,
            is_phone: false,
            pixel_ratio: 1.0,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Company {
    #[default]
    Local,
    Practice,
    Computer,
    Online,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Viewer {
    pub company: Company,
    pub team: Option<TeamId>,
}

impl Viewer {
    #[must_use]
    pub fn coaches(&self, team: TeamId) -> bool {
        self.team.is_none_or(|mine| mine == team)
    }
}
